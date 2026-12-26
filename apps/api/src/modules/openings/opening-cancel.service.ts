/**
 * الرجوع عن نقل وافقت عليه الإدارة: قيد معاكس لكل قيد، وشحناته تُلغى، والفرع يعود كما كان.
 * لا يصح إلا قبل أول عملية، فيُقفل ما دخل بالدفعة أولاً ثم يُفحص: من سبقنا يظهر أثره، ومن بعدنا ينتظر.
 */
import type { Opening } from "@dahab/shared";
import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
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
import { lockMerchantMoney } from "../payouts/dues.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import { labelOf, lockOpening, oneAtATime, openingFor, saveOpening } from "./opening-store.ts";
import { viewOpening } from "./openings.service.ts";

const REASON = "دفعة نقل ملغاة";

type Approved = OpeningRecord & { approvedAt: Date };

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
      if (row.status !== "approved" || row.approvedAt === null) {
        throw new AppError(409, "not_approved", "تُلغى الدفعة بعد الموافقة عليها. قبلها احذفها");
      }
      const opening = { ...row, approvedAt: row.approvedAt };
      await elevated(tx, async () => {
        const merchantIds = await lockAll(tx, opening);
        await assertUntouched(tx, opening, merchantIds);
        await reverseMoney(tx, opening, actor, reason);
        await closeAll(tx, opening, actor, reason);
        await dropMoves(tx, opening, actor);
        await cancelShipments(tx, opening, actor, reason);
        await tx
          .update(branches)
          .set({ isHandoverOnly: true })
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

/** بالترتيب نفسه في كل مكان: الشحنات، ثم مال التجار، ثم الفرع، فلا يُضاف له شيء ونحن نفحص */
async function lockAll(tx: Tx, opening: Approved): Promise<number[]> {
  await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(isFromIt(opening))
    .orderBy(asc(shipments.id))
    .for("update");
  const owed = await tx
    .selectDistinct({ id: merchantDues.merchantId })
    .from(merchantDues)
    .where(isDueOf(opening))
    .orderBy(asc(merchantDues.merchantId));
  for (const { id } of owed) await lockMerchantMoney(tx, id);
  await tx.select().from(branches).where(eq(branches.id, opening.branchId)).for("update");
  return owed.map(({ id }) => id);
}

/** سطور الدفعة تحمل فرعها ووقت دخولها نفسه */
const isDueOf = ({ branchId, approvedAt }: Approved) =>
  and(
    eq(merchantDues.kind, "opening"),
    eq(merchantDues.branchId, branchId),
    eq(merchantDues.cashAt, approvedAt),
  );

/** برقمها ولحظتها لا بنوع القيد: زيادة الصندوق قيد من نوع آخر */
const isEntryOf = ({ id, branchId, approvedAt }: Approved) =>
  sql`e.branch_id = ${branchId} and e.document_id = ${id} and e.at = ${approvedAt.toISOString()}`;

/** ما لا يغير شيئاً دخل بالدفعة: دخول وخروج، وتنزيل، وحسابات الموظفين، وجواب التاجر عن كشفه */
const HARMLESS = "^(auth|export|opening|user|team|courier\\.setup|agreement|customer)";

async function assertUntouched(tx: Tx, opening: Approved, merchantIds: number[]): Promise<void> {
  const { id, branchId } = opening;
  const since = sql`${opening.approvedAt.toISOString()}::timestamptz`;
  const his = sql`any(${sql.param(merchantIds)}::int[])`;
  const { rows } = await tx.execute<{ what: string | null }>(sql`
    with moved as materialized (
      select shipment_id as id from moved_shipments where opening_id = ${id}
    ), events as materialized (
      select e.id, e.shipment_id from shipment_events e join moved m on m.id = e.shipment_id
      where e.at >= ${since}
    ), entries as materialized (
      select max(e.id) as last from ledger_entries e where ${isEntryOf(opening)}
    )
    select case
      when (select count(*) from events) > (select count(*) from moved)
        then 'تغيّرت شحنة من الدفعة'
      when exists (select 1 from merchant_dues where ${isDueOf(opening)}
        and (payout_id is not null or paid_at is not null or void_at is not null))
        then 'طلب تاجر ماله أو استلمه'
      when exists (select 1 from ledger_entries e where e.branch_id = ${branchId}
          and e.id > (select coalesce(last, 0) from entries) and e.at >= ${since})
        or exists (select 1 from ledger_lines l join accounts a on a.id = l.account_id
          where a.merchant_id = ${his} and l.at >= ${since}
            and l.entry_id > (select coalesce(last, 0) from entries))
        then 'تحرك مال في الفرع أو عند أحد تجاره'
      when exists (select 1 from shipment_events e where e.branch_id = ${branchId}
          and e.at > ${since} and e.id > (select coalesce(max(id), 0) from events))
        then 'عمل الفرع على شحنة بعد الفتح'
      when exists (select 1 from audit_log l where l.at > ${since} and l.action !~ ${HARMLESS}
          and (l.branch_id = ${branchId} or l.merchant_id = ${his}
            or l.entity_id = any(array(select s.number from shipments s join moved m on m.id = s.id))))
        then 'تغيّر شيء في الفرع أو عند أحد تجاره'
      when exists (select 1 from opening_moves where opening_id = ${id} and status = 'done')
        then 'أُضيفت شحنة أو صُحح رصيد بعد النقل'
      when exists (select 1 from shipment_changes c join moved m on m.id = c.shipment_id)
        then 'طُلب تغيير شحنة من الدفعة'
    end as what`);
  const { what } = onlyRow(rows);
  if (what === null) return;
  const text = `بدأ العمل بعد النقل، فلا يُلغى: ${what}. كل خطأ يُصحح وحده`;
  throw new AppError(409, "work_started", text);
}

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
    .where(
      and(
        isNull(cases.closedAt),
        or(
          eq(cases.openingId, opening.id),
          sql`${cases.shipmentId} in (select shipment_id from moved_shipments
            where opening_id = ${opening.id})`,
        ),
      ),
    )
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
