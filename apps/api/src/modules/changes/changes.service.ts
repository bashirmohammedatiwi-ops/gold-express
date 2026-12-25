/** طلب التغيير وتنفيذه، وجواب من بيده الشحنة */
import {
  CHANGE_TROUBLES,
  type ChangeAnswerBody,
  type ChangeBody,
  type ChangeTrouble,
  changeTrouble,
  changeVerdict,
  troublesAt,
} from "@dahab/shared";
import { eq } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipmentChanges, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import { openCasesOf, openShipmentCase } from "../cases/shipment-cases.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import {
  forTimeline,
  hasResult,
  lockShipment,
  recordEvent,
  type ShipmentPatch,
  type ShipmentRow,
} from "../shipments/shipment-row.ts";
import { currentValue, situationOf } from "./change-facts.ts";
import {
  type ChangeRow,
  changeText,
  custodyOf,
  endChange,
  openChangesOf,
  saveChange,
  tellSupport,
} from "./change-file.ts";
import { mayAnswer } from "./change-rules.ts";

/** ما تكتبه القيمة في الشحنة. الموعد والإلغاء عمليتان لهما قواعدهما */
const FIELDS = {
  address: "address",
  phone: "recipientPhone",
  phone2: "recipientPhone2",
  note: "notes",
} as const;
type FieldKind = keyof typeof FIELDS;
const isField = (kind: string): kind is FieldKind => kind in FIELDS;

const patchOf = (kind: FieldKind, value: string | null): ShipmentPatch => ({
  [FIELDS[kind]]: value,
  // العنوان الجديد لم يفشل بعد
  ...(kind === "address" && { addressFailedAt: null }),
});

export class ChangesService {
  readonly #db: Db;
  readonly #events: Pick<Events, "shipment">;
  readonly #operations: OperationsService;

  constructor(db: Db, events: Pick<Events, "shipment">, operations: OperationsService) {
    this.#db = db;
    this.#events = events;
    this.#operations = operations;
  }

  /** يُنفذ الآن، وينتظر أن يؤكده من بيده الشحنة */
  ask(actor: Actor, number: string, body: ChangeBody): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const row = await lockShipment(tx, actor, number);
      if (await wasAsked(tx, actor, row, body)) return;
      const before = currentValue(body.kind, row);
      await assertAllowed(tx, row, body, before);
      for (const open of await openChangesOf(tx, row.id)) {
        if (open.kind === body.kind) await endChange(tx, open.id, "replaced");
      }
      const after = await this.#apply(tx, actor, row, body);
      const isOver = after.status === "cancelled";
      await elevated(tx, async () => {
        const { requestId, kind, asker, value, reason } = body;
        const custody = await custodyOf(tx, after);
        await tx.insert(shipmentChanges).values({
          ...{ requestId, kind, asker, reason, before, after: value },
          ...custody,
          dueAt: isOver ? null : custody.dueAt,
          shipmentId: row.id,
          status: isOver ? "done" : "waiting",
          askedBy: actor.id,
          askedByName: actor.fullName,
        });
      });
    });
  }

  answer(actor: Actor, id: number, { trouble, note }: ChangeAnswerBody): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const { row, change } = await lockChange(tx, actor, id);
      const way = mayAnswer(actor, row, change);
      if (!way) throw forbidden("يجيب من بيده الشحنة، أو المتابعة بعد أن تتصل به");
      if (way === "call" && !note) throw invalidField("note", "اكتب ما قاله في المكالمة");
      if (trouble && !troublesAt(change.place).includes(trouble)) {
        throw invalidField("trouble", "هذا السبب ليس لمن بيده الشحنة الآن");
      }
      await saveChange(tx, id, {
        status: trouble ? AFTER[changeTrouble(trouble).next] : "seen",
        dueAt: null,
        trouble,
        answerNote: note,
        answeredAt: new Date(),
        answeredBy: actor.id,
        answeredByName: actor.fullName,
      });
      const said = trouble ? `تعذر، ${CHANGE_TROUBLES[trouble].label}` : "شاهد التغيير";
      await recordEvent(tx, row, {
        type: "change_answer",
        actorId: actor.id,
        actorName: actor.fullName,
        branchId: actor.branchId ?? row.currentBranchId,
        note: [`${said}. ${changeText(change)}`, note].filter(Boolean).join(". "),
      });
      if (trouble) await this.#handle(tx, actor, row, change, trouble);
    });
  }

  async #apply(tx: Tx, actor: Actor, row: ShipmentRow, body: ChangeBody): Promise<ShipmentRow> {
    const note = body.reason ?? `بطلب ${body.asker === "merchant" ? "التاجر" : "الزبون"}`;
    switch (body.kind) {
      case "date":
        return this.#operations.apply(tx, actor, row, {
          operation: "set_date",
          postponedTo: body.value,
          note,
        });
      case "cancel":
        return this.#operations.apply(tx, actor, row, {
          operation: row.status === "new" ? "cancel" : "confirm_return",
          isAnswered: true,
          note,
        });
      default:
        return this.#write(tx, actor, row, patchOf(body.kind, body.value), body.reason);
    }
  }

  async #write(
    tx: Tx,
    actor: Actor,
    row: ShipmentRow,
    patch: ShipmentPatch,
    note: string | null,
  ): Promise<ShipmentRow> {
    // من يجيب عنها قد لا يملك تعديل بياناتها، ومن يطلبها فُحص في القواعد
    const after = onlyRow(
      await elevated(tx, () =>
        tx.update(shipments).set(patch).where(eq(shipments.id, row.id)).returning(),
      ),
    );
    const { addressFailedAt: _, ...told } = patch;
    const old = Object.fromEntries(
      Object.keys(told).map((key) => [key, row[key as keyof ShipmentRow]]),
    );
    const at = new Date();
    await recordEvent(tx, after, {
      at,
      type: "change",
      actorId: actor.id,
      actorName: actor.fullName,
      branchId: actor.branchId ?? row.currentBranchId,
      note,
      details: forTimeline({ before: old, after: told }),
    });
    await this.#events.shipment(tx, { type: "change", at, actor, note, before: row, after });
    return after;
  }

  async #handle(
    tx: Tx,
    actor: Actor,
    row: ShipmentRow,
    change: ChangeRow,
    trouble: ChangeTrouble,
  ): Promise<void> {
    const { label, next } = changeTrouble(trouble);
    if (next === "keep_old") {
      if (isField(change.kind)) {
        await this.#write(tx, actor, row, patchOf(change.kind, change.before), label);
      }
      return;
    }
    if (next === "case") {
      if ((await openCasesOf(tx, row.id, ["damaged"])).length > 0) return;
      await openShipmentCase(tx, row, { kind: "damaged", actor, note: label });
      return;
    }
    // تتوقف زيارتها اليوم ولا تُحسب محاولة
    if (change.place === "courier" && !hasResult(row)) {
      await this.#operations.apply(
        tx,
        actor,
        row,
        { operation: "not_reached", note: label },
        row.holderUserId ?? undefined,
      );
    }
    await tellSupport(tx, row, change, { why: `تعذر التغيير، ${label}`, actor });
  }
}

const AFTER = { keep_old: "kept_old", ask: "stuck", case: "stuck" } as const;

/** وصل الطلب نفسه قبلها */
async function wasAsked(tx: Tx, actor: Actor, row: ShipmentRow, { requestId, kind }: ChangeBody) {
  const [before] = await elevated(tx, () =>
    tx.select().from(shipmentChanges).where(eq(shipmentChanges.requestId, requestId)),
  );
  if (!before) return false;
  if (before.askedBy !== actor.id || before.shipmentId !== row.id || before.kind !== kind) {
    throw new AppError(409, "request_reused", "رقم العملية مستعمل لعملية أخرى");
  }
  return true;
}

async function assertAllowed(
  tx: Tx,
  row: ShipmentRow,
  { kind, value, reason }: ChangeBody,
  current: string | null,
): Promise<void> {
  const { facts } = await situationOf(tx, row);
  const { allow, why } = changeVerdict(kind, facts);
  if (allow === "no") throw new AppError(409, "change_not_allowed", why);
  if (allow === "decision" && !reason) throw invalidField("reason", `${why}. اكتب ما تأكدت منه`);
  if (kind === "cancel" && !reason) throw invalidField("reason", "اكتب سبب الإلغاء");
  if (value !== null && value === current) throw invalidField("value", "هذه قيمتها الآن");
}

/** الشحنة أولاً ثم تغييرها، كما في كل مكان */
async function lockChange(tx: Tx, actor: Actor, id: number) {
  const [found] = await tx
    .select({ number: shipments.number })
    .from(shipmentChanges)
    .innerJoin(shipments, eq(shipments.id, shipmentChanges.shipmentId))
    .where(eq(shipmentChanges.id, id));
  if (!found) throw notFound("طلب التغيير");
  const row = await lockShipment(tx, actor, found.number);
  const change = (await openChangesOf(tx, row.id)).find((open) => open.id === id);
  if (!change) throw new AppError(409, "already_answered", "أُجيب عن هذا التغيير أو استُبدل");
  return { row, change };
}
