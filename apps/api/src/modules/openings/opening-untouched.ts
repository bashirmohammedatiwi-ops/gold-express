/**
 * متى يصح الرجوع عن النقل. القاعدة واحدة: لم يتغير شيء دخل بالدفعة أو فتحته، ولم يُقفل يوم بعدها.
 * والفرع الذي كان ينتظر النقل ليبدأ يزيد عليها: لم يعمل شيئاً بعد. أما من يعمل على الجديد منذ مدة
 * فعمله الجديد يستمر ليلتها، ولا يمنع الرجوع.
 */
import { type SQL, sql } from "drizzle-orm";
import { onlyRow, type Tx } from "../../db/client.ts";
import { AppError } from "../../lib/errors.ts";
import type { Approved } from "./opening-store.ts";
import { isDueOf, isEntryOf } from "./opening-store.ts";

/** ما لا يغير شيئاً دخل بالدفعة: دخول وخروج، وتنزيل، وحسابات الموظفين، وجواب التاجر عن كشفه */
const HARMLESS = "^(auth|export|opening|user|team|courier\\.setup|agreement|customer)";
/** يكسب بها المندوب عمولة عن شحنة جديدة، ولا تمس عمولته القديمة */
const DELIVERIES = sql`('delivery', 'delivery_undone', 'delivery_cancelled',
  'piece_taken_back', 'collected_extra', 'return_paid', 'return_paid_undone')`;
/** سطر جديد للتاجر عن شحنة جديدة، لا يأخذ من قديمه شيئاً */
const NEW_DUES = sql`('delivery', 'delivery_undone', 'delivery_cancelled', 'return_fee',
  'return_paid', 'compensation', 'fee_refund', 'compensation_returned', 'difference_returned')`;

export async function assertUntouched(
  tx: Tx,
  opening: Approved,
  merchantIds: number[],
): Promise<void> {
  const { id, branchId } = opening;
  const since = sql`${opening.approvedAt.toISOString()}::timestamptz`;
  const his = sql`any(${sql.param(merchantIds)}::int[])`;
  const about = { opening, since, his };
  const { rows } = await tx.execute<{ what: string | null }>(sql`
    with moved as materialized (
      select shipment_id as id from moved_shipments where opening_id = ${id}
    ), events as materialized (
      select e.id, e.shipment_id from shipment_events e join moved m on m.id = e.shipment_id
      where e.at >= ${since}
    ), entries as materialized (
      select e.id, e.at from ledger_entries e where ${isEntryOf(opening)}
    ), touched as materialized (
      select distinct a.id, a.kind, a.user_id from entries e
        join ledger_lines l on l.entry_id = e.id and l.at = e.at
        join accounts a on a.id = l.account_id
    ), later as materialized (
      select l.account_id, e.kind from ledger_entries e
        join ledger_lines l on l.entry_id = e.id and l.at = e.at
      where e.at >= ${since} and e.id > (select coalesce(max(id), 0) from entries)
        and (e.branch_id = ${branchId}
          or l.account_id in (select id from accounts where merchant_id = ${his})
          or l.account_id in (select id from touched where user_id is not null))
    ), his_cases as materialized (
      select id from cases where opening_id = ${id} or shipment_id in (select id from moved)
    )
    select case
      when (select count(*) from events) > (select count(*) from moved)
        then 'تغيّرت شحنة من الدفعة'
      when exists (select 1 from merchant_dues where ${isDueOf(opening)}
        and (payout_id is not null or paid_at is not null or void_at is not null))
        then 'طلب تاجر ماله أو استلمه'
      ${opening.stageBefore === "alongside" ? touchedOnly(about) : anyWork(about)}
      when exists (select 1 from cash_closings where closed_at is null
          and courier_id in (select user_id from touched))
        then 'يُعدّ الآن نقد مندوب له في الدفعة ذمة أو عمولة'
      when exists (select 1 from cases c join moved m on m.id = c.shipment_id
          where c.created_at > ${since})
        then 'فُتحت قضية على شحنة من الدفعة'
      when exists (select 1 from opening_moves where opening_id = ${id} and status = 'done')
        then 'أُضيفت شحنة أو صُحح رصيد بعد النقل'
      when exists (select 1 from shipment_changes c join moved m on m.id = c.shipment_id)
        then 'طُلب تغيير شحنة من الدفعة'
      when exists (select 1 from case_events v join his_cases c on c.id = v.case_id
          where v.created_at > ${since} and v.kind <> 'opened' and v.actor_id is not null)
        then 'عُمل على قضية فتحها النقل'
      when exists (select 1 from branch_closings where branch_id = ${branchId}
          and closed_at > ${since})
        then 'انتهى يوم الفرع بعده'
    end as what`);
  const { what } = onlyRow(rows);
  if (what === null) return;
  const text = `بدأ العمل بعد النقل، فلا يُلغى: ${what}. كل خطأ يُصحح وحده`;
  throw new AppError(409, "work_started", text);
}

interface About {
  opening: Approved;
  since: SQL;
  /** أرقام تجار الدفعة */
  his: SQL;
}

/** فرع لم يعمل على الجديد قبل النقل: أي حركة فيه بداية عمله */
const anyWork = ({ opening: { branchId }, since, his }: About): SQL => sql`
  when exists (select 1 from later)
    then 'تحرك مال في الفرع أو عند أحد تجاره'
  when exists (select 1 from shipment_events e where e.branch_id = ${branchId}
      and e.at > ${since} and e.id > (select coalesce(max(id), 0) from events))
    then 'عمل الفرع على شحنة بعد الفتح'
  when exists (select 1 from audit_log l where l.at > ${since} and l.action !~ ${HARMLESS}
      and (l.branch_id = ${branchId} or l.merchant_id = ${his}
        or l.entity_id = any(array(select s.number from shipments s join moved m on m.id = s.id))))
    then 'تغيّر شيء في الفرع أو عند أحد تجاره'`;

/** فرع يعمل بالجديد أصلاً: يُسأل عما كتبت فيه الدفعة وحده، لا عن عمله كله */
const touchedOnly = ({ since, his }: About): SQL => sql`
  when exists (select 1 from later join accounts a on a.id = later.account_id
      where a.merchant_id = ${his} and later.kind not in ${NEW_DUES})
      or exists (select 1 from payouts where merchant_id = ${his} and created_at > ${since})
    then 'طلب تاجر من الدفعة ماله، أو خُصم منه'
  when exists (select 1 from later join touched t on t.id = later.account_id
      where t.user_id is not null and later.kind not in ${DELIVERIES})
    then 'تحرك نقد دخل بالدفعة، أو دين موظف فيها'
  when exists (select 1 from later join accounts a on a.id = later.account_id
      where a.kind = 'courier_cash' and later.kind = 'courier_closing'
        and a.user_id in (select user_id from touched))
    then 'استُلم نقد مندوب له في الدفعة ذمة أو عمولة'
  when exists (select 1 from audit_log l where l.at > ${since} and l.action !~ ${HARMLESS}
      and l.entity_id = any(array(select s.number from shipments s join moved m on m.id = s.id)))
    then 'تغيّرت شحنة من الدفعة'`;
