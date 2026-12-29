/**
 * الرجوع عن نقل وافقت عليه الإدارة: قيد معاكس لكل قيد، وشحناته تُلغى، والفرع يعود كما كان.
 * متى يصح في opening-untouched.ts، فيُقفل ما دخل بالدفعة أولاً ثم يُفحص: من سبقنا يظهر أثره، ومن بعدنا ينتظر.
 */
import type { Opening } from "@dahab/shared";
import { and, asc, count, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  branches,
  cases,
  charges,
  merchantDues,
  openingMoves,
  shipments,
  trips,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden } from "../../lib/errors.ts";
import { closeCase } from "../cases/case-file.ts";
import { relieve } from "../charges/charge-debt.ts";
import { holdCourier } from "../courier-days/duty.ts";
import { countListed } from "../dashboard/branch-days.ts";
import { lockMerchantMoney } from "../payouts/dues.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import {
  type Approved,
  isDueOf,
  isEntryOf,
  labelOf,
  lockOpening,
  oneAtATime,
  openingFor,
  saveOpening,
} from "./opening-store.ts";
import { assertUntouched } from "./opening-untouched.ts";
import { viewOpening } from "./openings.service.ts";

const REASON = "دفعة نقل ملغاة";

export class OpeningCancel {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  cancel(actor: Actor, id: number, reason: string, meta: RequestMeta): Promise<Opening> {
    return this.#db.asActor(actor, async (tx) => {
      if (actor.scope !== "company") throw forbidden("تلغيه الإدارة العامة");
      await openingFor(tx, actor, id);
      await oneAtATime(tx);
      const row = await lockOpening(tx, id);
      if (row.status !== "approved" || row.approvedAt === null || row.stageBefore === null) {
        throw new AppError(409, "not_approved", "تُلغى الدفعة بعد الموافقة عليها. قبلها احذفها");
      }
      const { approvedAt, stageBefore } = row;
      const opening = { ...row, approvedAt, stageBefore };
      await elevated(tx, async () => {
        const merchantIds = await lockAll(tx, opening);
        await assertUntouched(tx, opening, merchantIds);
        await reverseMoney(tx, opening, actor, reason);
        await closeAll(tx, opening, actor, reason);
        await dropMoves(tx, opening, actor);
        await cancelShipments(tx, opening, actor, reason);
        await tx
          .update(branches)
          .set({ stage: stageBefore })
          .where(eq(branches.id, opening.branchId));
      });
      await saveOpening(tx, id, {
        ...{ status: "cancelled", cancelledBy: actor.id, cancelledAt: new Date() },
        cancelReason: reason,
      });
      await writeAudit(tx, meta, {
        ...{ actor, action: "opening.cancelled", branchId: opening.branchId },
        ...{ entity: await labelOf(tx, opening), after: { reason } },
      });
      return viewOpening(tx, actor, id);
    });
  }
}

const isFromIt = ({ id }: OpeningRecord) =>
  sql`${shipments.id} in (select shipment_id from moved_shipments where opening_id = ${id})`;

const isCaseOf = ({ id }: OpeningRecord) =>
  or(
    eq(cases.openingId, id),
    sql`${cases.shipmentId} in (select shipment_id from moved_shipments where opening_id = ${id})`,
  );

/** بالترتيب نفسه في كل مكان: الشحنات، ثم المندوبون، ثم مال التجار، ثم القضايا، ثم الفرع، فلا يُضاف له شيء ونحن نفحص */
async function lockAll(tx: Tx, opening: Approved): Promise<number[]> {
  await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(isFromIt(opening))
    .orderBy(asc(shipments.id))
    .for("update");
  // إقفال المندوب يقرأ عمولته ويدفعها نقداً، فلا يمشي مع إلغائها
  for (const { id } of await staffOf(tx, opening)) await holdCourier(tx, id);
  const owed = await tx
    .selectDistinct({ id: merchantDues.merchantId })
    .from(merchantDues)
    .where(isDueOf(opening))
    .orderBy(asc(merchantDues.merchantId));
  for (const { id } of owed) await lockMerchantMoney(tx, id);
  await tx
    .select({ id: cases.id })
    .from(cases)
    .where(isCaseOf(opening))
    .orderBy(asc(cases.id))
    .for("update");
  await tx.select().from(branches).where(eq(branches.id, opening.branchId)).for("update");
  return owed.map(({ id }) => id);
}

/** من دخلت له بالدفعة ذمة أو عمولة أو دين */
const staffOf = async (tx: Tx, opening: Approved) =>
  (
    await tx.execute<{ id: string }>(sql`select distinct a.user_id as id from ledger_entries e
      join ledger_lines l on l.entry_id = e.id and l.at = e.at
      join accounts a on a.id = l.account_id
      where ${isEntryOf(opening)} and a.user_id is not null order by 1`)
  ).rows;

async function reverseMoney(tx: Tx, opening: Approved, actor: Actor, reason: string) {
  await tx.execute(sql`
    select post_entry('opening_cancelled', now(), e.branch_id, null, e.document_id, ${actor.id}::uuid,
      ${actor.fullName}, ${reason}, e.lines)
    from (
      select e.id, e.branch_id, e.document_id, jsonb_agg(jsonb_build_object('kind', a.kind,
        'branch_id', a.branch_id, 'user_id', a.user_id, 'merchant_id', a.merchant_id,
        'amount', -l.amount) order by l.position) as lines
      from ledger_entries e
        join ledger_lines l on l.entry_id = e.id and l.at = e.at
        join accounts a on a.id = l.account_id
      where ${isEntryOf(opening)} group by e.id, e.branch_id, e.document_id order by e.id
    ) e`);
  await tx.update(merchantDues).set({ voidAt: new Date() }).where(isDueOf(opening));
}

/** ما فتحته الدفعة: قضايا الفروق والفقدان، وديون الموظفين */
async function closeAll(tx: Tx, opening: Approved, actor: Actor, reason: string): Promise<void> {
  const debts = await tx
    .select({ caseId: charges.caseId, amount: charges.value })
    .from(charges)
    .innerJoin(cases, eq(cases.id, charges.caseId))
    .where(eq(cases.openingId, opening.id));
  for (const { caseId, amount } of debts) await relieve(tx, caseId, amount, actor, REASON);
  const open = await tx
    .select({ id: cases.id, merchantId: cases.merchantId })
    .from(cases)
    .where(and(isNull(cases.closedAt), isCaseOf(opening)))
    .orderBy(asc(cases.id));
  for (const row of open) {
    await closeCase(tx, row, { outcome: "move_cancelled", actor, note: reason });
  }
}

/** ما ينتظر موافقة عن هذه الدفعة سقط معها */
const dropMoves = (tx: Tx, { id }: Approved, actor: Actor) =>
  tx
    .update(openingMoves)
    .set({ status: "refused", refusedByName: actor.fullName, refuseReason: REASON })
    .where(and(eq(openingMoves.openingId, id), eq(openingMoves.status, "waiting")));

async function cancelShipments(tx: Tx, opening: Approved, actor: Actor, reason: string) {
  const at = new Date();
  const listed = await tx
    .select({ branchId: shipments.currentBranchId, count: count() })
    .from(shipments)
    .where(and(isFromIt(opening), isNotNull(shipments.listedAt)))
    .groupBy(shipments.currentBranchId);
  for (const one of listed) await countListed(tx, opening.approvedAt, one.branchId, -one.count);
  await tx
    .update(shipments)
    .set({
      ...{ status: "cancelled", statusChangedAt: at, holderType: "none" },
      ...{ holderUserId: null, holderName: null, tripId: null, nextBranchId: null },
    })
    .where(isFromIt(opening));
  await tx.execute(sql`
    insert into shipment_events (at, shipment_id, type, status, actor_id, actor_name, branch_id, note)
    select ${at.toISOString()}::timestamptz, s.id, 'cancel', s.status, ${actor.id}::uuid,
      ${actor.fullName}, s.current_branch_id, ${`${REASON}. ${reason}`}
    from shipments s join moved_shipments m on m.shipment_id = s.id
    where m.opening_id = ${opening.id}`);
  await tx
    .update(trips)
    .set({ status: "cancelled", closedAt: at })
    .where(
      sql`${trips.id} in (select t.trip_id from trip_shipments t
        join moved_shipments m on m.shipment_id = t.shipment_id where m.opening_id = ${opening.id})`,
    );
}
