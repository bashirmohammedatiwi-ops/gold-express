/**
 * مطابقة الشركات: كشفها من ملف أو من نظامها، ونتيجته، ومتابعة كل فرق. لا تكتب مالاً: الفرق
 * يُحسم من حسابها، والمال يتحرك بالتسوية وحدها.
 */
import {
  RECONCILE_STEPS,
  type ReconcileReceived,
  type ReconcileRow,
  type ReconcileSource,
  type Reconciliation,
  type ReconciliationFile,
  type reconcileFileQuery,
  type reconcileHoldBody,
  type reconcileRowsQuery,
  type reconcileStepBody,
  type reconcileSystemBody,
  type StatementLine,
} from "@dahab/shared";
import { and, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../../db/client.ts";
import {
  carrierReconciliations,
  carrierReconciliationRows as rows,
  shipments,
} from "../../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../../lib/audit.ts";
import { AppError } from "../../../lib/errors.ts";
import { PAGE } from "../../../lib/page.ts";
import { SHIPMENT_LOCK } from "../../shipments/shipment-row.ts";
import { type CarrierRecord, carrierOf, saveCarrier } from "../carrier-file.ts";
import { lineOf, saveLine } from "../carrier-money.ts";
import { assertOffice, reconciles, seesMoney } from "../carrier-rights.ts";
import type { CarrierLink } from "../link/carrier-link.ts";
import { compareNow } from "./compare.ts";
import { chunksOf, ourStatement } from "./our-side.ts";
import type { Period } from "./period.ts";
import { fileOf, listOf, onlyRowOf, rowsOf, rowView } from "./reconciliation-view.ts";
import { readTheirFile } from "./their-file.ts";
import { statementFrom } from "./their-system.ts";

type FileQuery = z.output<typeof reconcileFileQuery>;

export class Reconciliations {
  readonly #db: Db;
  readonly #link: Pick<CarrierLink, "connectorOf">;

  constructor(db: Db, link: Pick<CarrierLink, "connectorOf">) {
    this.#db = db;
    this.#link = link;
  }

  list(actor: Actor, carrierId: number, cursor?: number, size = PAGE) {
    assertOffice(seesMoney(actor));
    return this.#db.asActor(actor, async (tx) => {
      await carrierOf(tx, carrierId);
      return elevated(tx, () => listOf(tx, carrierId, cursor, size));
    });
  }

  file(actor: Actor, id: number): Promise<ReconciliationFile> {
    assertOffice(seesMoney(actor));
    return this.#db.asActor(actor, (tx) => elevated(tx, () => fileOf(tx, id, reconciles(actor))));
  }

  rows(actor: Actor, id: number, query: z.output<typeof reconcileRowsQuery>, size = PAGE) {
    assertOffice(seesMoney(actor));
    return this.#db.asActor(actor, (tx) =>
      elevated(tx, async () => {
        await fileOf(tx, id, false);
        return rowsOf(tx, id, query, size);
      }),
    );
  }

  /** ما عندنا في هذه الأيام، بأعمدة الكشف الذي نقرؤه */
  statement(actor: Actor, carrierId: number, period: Period) {
    assertOffice(seesMoney(actor));
    return this.#db.asActor(actor, async (tx) => {
      const { name } = await carrierOf(tx, carrierId);
      return {
        carrierName: name,
        items: await elevated(tx, () => ourStatement(tx, carrierId, period)),
      };
    });
  }

  async receiveFile(
    actor: Actor,
    carrierId: number,
    { file, query }: { file: Buffer; query: FileQuery },
    meta: RequestMeta,
  ): Promise<ReconcileReceived> {
    assertOffice(reconciles(actor));
    const carrier = await this.#db.asActor(actor, (tx) => carrierOf(tx, carrierId));
    const read = await readTheirFile(file, carrier, query.columns);
    if ("unread" in read) return read.unread;
    const { name: fileName, columns: _, ...asked } = query;
    const { id } = await this.#db.asActor(actor, async (tx) => {
      if (read.headers) await saveCarrier(tx, carrierId, { statementHeaders: read.headers });
      return start(
        tx,
        carrier,
        { ...asked, source: "file", fileName, by: byActor(actor), meta },
        read.lines,
      );
    });
    return { id, headers: [], columns: {} };
  }

  /** الاتصال خارج المعاملة، فلا ينتظر أحد نظاماً بطيئاً */
  async fromSystem(
    actor: Actor,
    carrierId: number,
    asked: z.output<typeof reconcileSystemBody>,
    meta: RequestMeta,
  ): Promise<{ id: number }> {
    assertOffice(reconciles(actor));
    const carrier = await this.#db.asActor(actor, (tx) => carrierOf(tx, carrierId));
    const connector = this.#link.connectorOf(carrier);
    if (!connector) {
      throw new AppError(409, "no_system", "لا نتصل بنظام هذه الشركة. ارفع كشفها في ملف");
    }
    const lines = await statementFrom(this.#db, connector, carrierId, asked);
    return this.#db.asActor(actor, (tx) =>
      start(
        tx,
        carrier,
        { ...asked, source: "system", fileName: null, by: byActor(actor), meta },
        lines,
      ),
    );
  }

  /** صُحّح شيء عندنا أو عُرف معنى حالة: تُعاد بما قالته الشركة نفسه */
  again(actor: Actor, id: number, meta: RequestMeta): Promise<ReconciliationFile> {
    assertOffice(reconciles(actor));
    return this.#db.asActor(actor, async (tx) => {
      const before = await elevated(tx, () => fileOf(tx, id, true));
      await elevated(tx, () => compareNow(tx, id));
      const after = await elevated(tx, () => fileOf(tx, id, true));
      await writeAudit(tx, meta, {
        ...{ actor, action: "carrier.reconciled_again" },
        entity: { id: after.carrierId, label: after.carrierName },
        before: countsOf(before),
        after: { reconciliation: id, ...countsOf(after) },
      });
      return after;
    });
  }

  /** ما وصل إليه الفرق. was ما رآه من يضغط، فلا يمحو أحد ما كتبه غيره قبل لحظة */
  follow(
    actor: Actor,
    rowId: number,
    { was, step, note }: z.output<typeof reconcileStepBody>,
    meta: RequestMeta,
  ): Promise<ReconcileRow> {
    assertOffice(reconciles(actor));
    return this.#db.asActor(actor, async (tx) => {
      const { row, name } = await this.#differing(tx, rowId);
      if (row.step !== was) throw changedMeanwhile();
      const [after] = await elevated(tx, () =>
        tx
          .update(rows)
          .set({ step, note, noteByName: actor.fullName, noteAt: sql`now()` })
          .where(eq(rows.id, rowId))
          .returning(),
      );
      await writeAudit(tx, meta, {
        ...{ actor, action: "carrier.difference_followed" },
        entity: { id: row.carrierId, label: name },
        before: { step: RECONCILE_STEPS[row.step] },
        after: { shipment: row.number, step: RECONCILE_STEPS[step], note },
      });
      return rowView(after ?? row);
    });
  }

  /**
   * قالت في كشفها إنها قبضت غير مبلغنا: يقف سطر حسابها حتى يُحسم، كأنها قالته في خبرها. لا يُكتب
   * مال، ولا يدخل السطر تسوية قبل الحسم.
   */
  hold(
    actor: Actor,
    rowId: number,
    { note }: z.output<typeof reconcileHoldBody>,
    meta: RequestMeta,
  ): Promise<ReconcileRow> {
    assertOffice(reconciles(actor));
    return this.#db.asActor(actor, async (tx) => {
      const { row, name } = await this.#differing(tx, rowId);
      const said = row.saidCash;
      if (!rowView(row).canHold || said === null) {
        throw new AppError(409, "nothing_to_hold", "مبلغ هذه الشحنة لا يحتاج إيقافاً");
      }
      const line = await lineOfShipment(tx, row.number);
      if (!line || line.isDisputed || line.settlementId !== null || line.decidedByName !== null) {
        throw new AppError(409, "nothing_to_hold", "مبلغها سُوّي أو حُسم. طابق من جديد لتراه");
      }
      if (line.cash === said) throw changedMeanwhile();
      await saveLine(tx, line.id, { saidCash: said, isDisputed: true });
      const reasons = row.reasons.map((one) => (one === "other_amount" ? "on_hold" : one));
      const [after] = await elevated(tx, () =>
        tx
          .update(rows)
          .set({ reasons, note: note ?? row.note, noteByName: actor.fullName, noteAt: sql`now()` })
          .where(eq(rows.id, rowId))
          .returning(),
      );
      await writeAudit(tx, meta, {
        ...{ actor, action: "carrier.amount_held" },
        entity: { id: row.carrierId, label: name },
        after: { shipment: row.number, ours: line.cash, theirs: said, note },
      });
      return rowView(after ?? row);
    });
  }

  async #differing(tx: Tx, rowId: number) {
    const row = await elevated(tx, () => onlyRowOf(tx, rowId));
    if (row.outcome === "matched") throw changedMeanwhile();
    const { name } = await carrierOf(tx, row.carrierId);
    return { row, name };
  }
}

const changedMeanwhile = () =>
  new AppError(409, "changed", "تغيّر هذا الفرق قبل أن تحفظ. راجعه ثم أعد المحاولة");

/** الشحنة تُقفل قبل سطر حسابها، كما في كل ما يغيره */
async function lineOfShipment(tx: Tx, number: string) {
  const [found] = await elevated(tx, () =>
    tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(eq(shipments.number, number))
      .for(SHIPMENT_LOCK),
  );
  return found ? lineOf(tx, found.id, "delivery") : null;
}

const countsOf = (
  one: Pick<Reconciliation, "matched" | "different" | "missingHere" | "missingThere">,
) => ({
  ...{ matched: one.matched, different: one.different },
  ...{ missingHere: one.missingHere, missingThere: one.missingThere },
});

/** من طابق، كما يُكتب في المطابقة وفي سجل النشاط */
export interface Reconciler {
  /** موظفنا. null إذا وصل الكشف من الشركة نفسها */
  id: string | null;
  name: string;
  signs: Pick<AuditEvent, "actor" | "member" | "merchantId">;
}
const byActor = (actor: Actor): Reconciler => ({
  ...{ id: actor.id, name: actor.fullName, signs: { actor } },
});

interface Start extends Period {
  requestId: string;
  source: ReconcileSource;
  fileName: string | null;
  by: Reconciler;
  meta: RequestMeta;
}
/** ضغطتان بالرقم نفسه مطابقة واحدة */
export async function start(
  tx: Tx,
  { merchantId: carrierId, name }: CarrierRecord,
  { by, meta, from, to, ...asked }: Start,
  lines: readonly StatementLine[],
): Promise<{ id: number }> {
  const made = await elevated(tx, async () => {
    const [created] = await tx
      .insert(carrierReconciliations)
      .values({
        ...{ ...asked, carrierId, fromDay: from, toDay: to },
        ...{ byId: by.id, byName: by.name },
      })
      .onConflictDoNothing()
      .returning({ id: carrierReconciliations.id });
    if (!created) return null;
    for (const chunk of chunksOf(lines)) {
      await tx.insert(rows).values(
        chunk.map((one) => ({
          ...{ reconciliationId: created.id, carrierId, line: one.line },
          ...{ number: one.number, theirNumber: one.theirNumber },
          ...{ saidState: one.state, saidCash: one.cash, saidFee: one.fee, saidDay: one.day },
          // تملؤها المطابقة بعد لحظة
          ...{ isOurs: false, outcome: "missing_here" as const, differs: [], reasons: [] },
        })),
      );
    }
    return compareNow(tx, created.id);
  });
  if (made) {
    await writeAudit(tx, meta, {
      ...by.signs,
      action: "carrier.reconciled",
      entity: { id: carrierId, label: name },
      after: { reconciliation: made.id, from, to, ...countsOf(made) },
    });
    return { id: made.id };
  }
  const [before] = await elevated(tx, () =>
    tx
      .select({ id: carrierReconciliations.id })
      .from(carrierReconciliations)
      .where(
        and(
          eq(carrierReconciliations.carrierId, carrierId),
          eq(carrierReconciliations.requestId, asked.requestId),
        ),
      ),
  );
  if (!before) throw new Error(`reconciliation ${asked.requestId} vanished`);
  return before;
}
