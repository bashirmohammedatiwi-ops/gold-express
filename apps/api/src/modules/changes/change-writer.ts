/** تنفيذ التغيير على الشحنة وحفظ صفه. الطريق واحد، سواء طلبه موظفنا بعد اتصال أو موظف التاجر أو الزبون */
import { type ChangeBody, type ChangeKind, needsValue } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { shipmentChanges, shipments } from "../../db/schema/index.ts";
import { signerOf } from "../../lib/actor.ts";
import { NO_REQUEST, writeAudit } from "../../lib/audit.ts";
import { AppError } from "../../lib/errors.ts";
import type { Events } from "../../lib/events.ts";
import type { OperationsService } from "../shipments/operations.service.ts";
import {
  type AnyAuthor,
  forTimeline,
  recordEvent,
  type ShipmentPatch,
  type ShipmentRow,
  signedBy,
} from "../shipments/shipment-row.ts";
import {
  type ChangeRow,
  custodyOf,
  endChange,
  type FieldKind,
  openChangesOf,
} from "./change-file.ts";

/** ما تكتبه القيمة في الشحنة. الموعد والإلغاء عمليتان لهما قواعدهما */
const FIELDS: Record<FieldKind, keyof ShipmentPatch> = {
  address: "address",
  phone: "recipientPhone",
  phone2: "recipientPhone2",
  note: "notes",
  amount: "codAmount",
};
interface NewValue {
  kind: FieldKind;
  value: string | null;
  note: string | null;
  /** عنوان قديم يعود ومعه تعثره. الجديد لم يفشل بعد */
  addressFailedAt?: Date | null;
}
const patchOf = (
  { kind, value, addressFailedAt = null }: NewValue,
  row: ShipmentRow,
): ShipmentPatch => ({
  ...(kind === "amount" ? amountPatch(Number(value), row) : { [FIELDS[kind]]: value }),
  ...(kind === "address" && { addressFailedAt }),
});

/** القيمة المعلنة لا تقل عن المبلغ، ولا تضيع إذا صار المبلغ صفراً */
function amountPatch(codAmount: number, { codAmount: before, declaredValue }: ShipmentRow) {
  const value = declaredValue ?? (needsValue(codAmount) ? before : null);
  return { codAmount, declaredValue: value && Math.max(value, codAmount) };
}

export type Wanted = Pick<ChangeBody, "asker" | "kind" | "value" | "reason">;
type NewChange = Omit<Wanted, "kind"> & { kind: ChangeKind } & {
  requestId: string;
  before: string | null;
  byOwner?: boolean;
  byAssistant?: boolean;
};

export class ChangeWriter {
  readonly #events: Pick<Events, "shipment">;
  readonly #operations: OperationsService;

  constructor(events: Pick<Events, "shipment">, operations: OperationsService) {
    this.#events = events;
    this.#operations = operations;
  }

  /** الرفض خطأ AppError قبل أي تغيير */
  apply(tx: Tx, author: AnyAuthor, row: ShipmentRow, wanted: Wanted): Promise<ShipmentRow> {
    const { kind, value, asker, reason } = wanted;
    const note = reason ?? `بطلب ${asker === "merchant" ? "التاجر" : "الزبون"}`;
    if (kind === "date") return this.#setDate(tx, author, row, { postponedTo: value ?? "", note });
    if (kind === "cancel") return this.#cancel(tx, author, row, note);
    return this.write(tx, author, row, { kind, value, note: reason });
  }

  /** من يطلب التغيير قد لا يملك تعديل بيانات الشحنة، وحقه فيه فُحص في القواعد */
  async write(tx: Tx, author: AnyAuthor, row: ShipmentRow, wanted: NewValue): Promise<ShipmentRow> {
    const { kind, note } = wanted;
    const patch = patchOf(wanted, row);
    const after = onlyRow(
      await elevated(tx, () =>
        tx.update(shipments).set(patch).where(eq(shipments.id, row.id)).returning(),
      ),
    );
    const field = FIELDS[kind] as keyof ShipmentRow & keyof ShipmentPatch;
    const happening = { type: "change", at: new Date(), note } as const;
    const details = forTimeline({
      ...{ before: { [field]: row[field] }, after: { [field]: patch[field] } },
    });
    await recordEvent(tx, after, { ...happening, ...signedBy(author, row), details });
    const actor = "actor" in author ? author.actor : null;
    // ما غيّره التاجر من بوابته يُكتب هناك باسم موظفه
    if (actor) {
      await writeAudit(tx, NO_REQUEST, {
        ...{ actor, action: "shipment.changed", entity: { id: row.number, label: row.number } },
        ...{ branchId: actor.branchId ?? row.currentBranchId ?? row.originBranchId, ...details },
      });
    }
    await this.#events.shipment(tx, { ...happening, actor, before: row, after });
    return after;
  }

  /** يحل محل ما لم ينتهِ من نوعه. after الشحنة بعد تنفيذه، وغيابها يعني أنه ينتظر قرار المتابعة */
  async record(
    tx: Tx,
    author: AnyAuthor,
    row: ShipmentRow,
    { value, ...change }: NewChange,
    after?: ShipmentRow,
  ): Promise<ChangeRow> {
    return elevated(tx, async () => {
      for (const open of await openChangesOf(tx, row.id)) {
        if (open.kind === change.kind) await endChange(tx, open.id, "replaced");
      }
      const [saved] = await tx
        .insert(shipmentChanges)
        .values({
          ...change,
          ...(after ? await stateAfter(tx, after) : await stateAsked(tx, row)),
          ...askedBy(author),
          after: value,
          addressFailedAt: change.kind === "address" ? row.addressFailedAt : null,
          shipmentId: row.id,
        })
        .returning();
      return onlyRow(saved ? [saved] : []);
    });
  }

  #setDate(
    tx: Tx,
    author: AnyAuthor,
    row: ShipmentRow,
    date: { postponedTo: string; note: string },
  ): Promise<ShipmentRow> {
    return "actor" in author
      ? this.#operations.apply(tx, author.actor, row, { operation: "set_date", ...date })
      : this.#operations.setDateFor(tx, author, row, date);
  }

  async #cancel(tx: Tx, author: AnyAuthor, row: ShipmentRow, note: string): Promise<ShipmentRow> {
    // التاجر يلغي ما لم نستلمه من صفحة شحنته، وبعده يقرر موظف
    if (!("actor" in author)) throw new AppError(409, "needs_staff", "يقرر الإيقاف موظف المتابعة");
    return this.#operations.apply(tx, author.actor, row, {
      operation: row.status === "new" ? "cancel" : "confirm_return",
      isAnswered: true,
      note,
    });
  }
}

/** ينتظر أن يؤكده من بيده الشحنة، إلا إذا انتهت به */
export async function stateAfter(tx: Tx, after: ShipmentRow) {
  const custody = await custodyOf(tx, after);
  return after.status === "cancelled"
    ? { ...custody, status: "done" as const, dueAt: null }
    : { ...custody, status: "waiting" as const };
}
const stateAsked = async (tx: Tx, row: ShipmentRow) => ({
  ...(await custodyOf(tx, row)),
  status: "asked" as const,
  dueAt: null,
});

function askedBy(author: AnyAuthor) {
  if ("actor" in author) return { askedBy: author.actor.id, askedByName: author.actor.fullName };
  const { memberId, fullName } = "member" in author ? signerOf(author.member) : author.customer;
  return { askedByMember: memberId, askedByName: fullName };
}
