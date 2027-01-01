/** ما يختاره المستخدم في فلاتر الشحنات، شرطاً شرطاً */
import { NO_ONE } from "@dahab/shared";
import {
  and,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../../db/client.ts";
import {
  followUpCalls,
  merchantDues,
  shipmentEntries,
  shipmentEvents,
  shipments,
  storeEntries,
  tripShipments,
} from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import {
  branchIdsOfRegion,
  IS_DELIVERED,
  IS_LATE,
  IS_OPEN,
  IS_UNPRINTED,
} from "../../lib/scope.ts";
import { endOf, startOf } from "../../lib/today.ts";
import { hoursAgo } from "../branch-alerts/finding.ts";
import { moneyIs } from "./money-place.ts";
import { outcomesOf } from "./outcomes.ts";
import type { Filters } from "./shipment-paths.ts";
import { stageOf } from "./work-stages.ts";

type Condition = SQL | undefined;

const given = <T>(value: T | undefined, condition: (value: T) => Condition): Condition =>
  value === undefined ? undefined : condition(value);

export const onDays = (
  column: PgColumn | SQL,
  from: string | undefined,
  to: string | undefined,
) => [
  given(from, (day) => sql`${column} >= ${startOf(day)}`),
  given(to, (day) => sql`${column} < ${endOf(day)}`),
];

const BAGHDAD_DAY = sql`(now() at time zone 'Asia/Baghdad')::date`;
/** الموعد يبقى مكتوباً بعد أن تنتهي الشحنة، ولا يعني شيئاً */
const POSTPONED: Record<NonNullable<Filters["postponed"]>, SQL> = {
  past: sql`(${IS_OPEN} and ${shipments.postponedTo} < ${BAGHDAD_DAY})`,
  today: sql`(${IS_OPEN} and ${shipments.postponedTo} = ${BAGHDAD_DAY})`,
  later: sql`(${IS_OPEN} and ${shipments.postponedTo} > ${BAGHDAD_DAY})`,
};

/** ما يُدخل الشحنة مخزن فرع. غيرها قد يكتبه موظف فرع آخر وهي ليست عنده. لها فهرسها */
export const isEntryOf = (branchId: number) =>
  sql`e.branch_id = ${branchId} and e.type in ('warehouse_in', 'arrive', 'back_to_warehouse')`;
const enteredStoreOf = (branchId: number) =>
  sql`exists (select from ${shipmentEvents} e where e.shipment_id = ${shipments.id}
    and ${isEntryOf(branchId)})`;

/** أول دخولها أحد مخازننا */
export const STORED_AT = sql<Date | null>`(select ${storeEntries.at} from ${storeEntries}
  where ${storeEntries.shipmentId} = ${shipments.id})`.mapWith(storeEntries.at);

/** ما كتبه بيده، بلا ما تراجع عنه. رقم كل إضافة باسم صاحبها ويُحفظ 30 يوماً */
const enteredBy = (actor: Actor) =>
  sql`(${shipments.status} <> 'cancelled' and ${shipments.id} in (
    select ${shipmentEntries.shipmentId} from ${shipmentEntries}
    where ${shipmentEntries.userId} = ${actor.id} and ${shipmentEntries.source} = 'staff'))`;

/** المستند يذكر شحناته في جدوله. السطر الملغى يبقى في إقفاله: نقده عُدّ فيه */
function documented({ payoutId, closingId, tripId }: Filters): Condition[] {
  const listed = (table: typeof merchantDues | typeof tripShipments, one: SQL) =>
    sql`${shipments.id} in (select ${table.shipmentId} from ${table} where ${one})`;
  return [
    given(payoutId, (id) => listed(merchantDues, eq(merchantDues.payoutId, id))),
    given(closingId, (id) => listed(merchantDues, eq(merchantDues.closingId, id))),
    given(tripId, (id) => listed(tripShipments, eq(tripShipments.tripId, id))),
  ];
}

/** من ساعة خروجها، ولا يعيدها النقل إلى مندوب آخر إلى الصفر. ما عند شركة توصيل له مواعيده */
const withCourierSince = (hours: number) =>
  sql`(${shipments.status} = 'out_for_delivery' and ${shipments.holderType} = 'courier'
    and ${shipments.wentOutAt} < now() - make_interval(hours => ${hours}))`;

/** أين هي ولمن */
function placed(query: Filters): Condition[] {
  const { originBranchId, destinationBranchId, currentBranchId } = shipments;
  return [
    given(query.branchId, (id) => or(eq(originBranchId, id), eq(destinationBranchId, id))),
    given(query.atBranchId, (id) => eq(currentBranchId, id)),
    given(query.fromBranchId, (id) => eq(originBranchId, id)),
    given(query.toBranchId, (id) => eq(destinationBranchId, id)),
    given(query.passedBranchId, enteredStoreOf),
    given(query.regionId, (id) => inArray(currentBranchId, branchIdsOfRegion(id))),
    given(query.stationId, (id) => eq(shipments.stationId, id)),
    given(query.governorate, (governorate) => eq(shipments.governorate, governorate)),
    given(query.merchantId, (id) => eq(shipments.merchantId, id)),
    given(query.courierId, isOrNone(shipments.holderUserId)),
    given(query.fromRegionId, (id) => inArray(originBranchId, branchIdsOfRegion(id))),
    given(query.touchesRegionId, (id) =>
      or(
        inArray(originBranchId, branchIdsOfRegion(id)),
        inArray(destinationBranchId, branchIdsOfRegion(id)),
      ),
    ),
    given(query.storeId, isOrNone(shipments.storeId)),
    given(query.lastCourierId, isOrNone(shipments.courierId)),
  ];
}

const isOrNone =
  (column: PgColumn) =>
  (value: string | number): SQL =>
    value === NO_ONE ? isNull(column) : eq(column, value);

/** كيف دخلت، ومن لم يقدر على تسليمها، ومن زبونها */
function recorded(query: Filters): Condition[] {
  const { id, status, merchantId, storeId, recipientPhone } = shipments;
  const { failedBy, failedFrom, failedTo } = query;
  const { calledBy, calledFrom, calledTo } = query;
  const entry = (one: SQL) =>
    sql`${id} in (select ${shipmentEntries.shipmentId} from ${shipmentEntries} where ${one})`;
  // ما سُلّم في الزيارة نفسها تسليم وحده، كما في أرقام المندوب والفرع
  const failed = and(
    sql`${shipmentEvents.type} in ('fail_attempt', 'postpone')`,
    sql`not (one.status in ('delivered', 'partially_delivered')
      and coalesce(${shipmentEvents.at} >= one.listed_at, false))`,
    given(failedBy, (courierId) => eq(shipmentEvents.actorId, courierId)),
    ...onDays(shipmentEvents.at, failedFrom, failedTo),
  );
  return [
    given(query.outcome, (outcome) => outcomesOf(shipments)[outcome]),
    given(query.stage, (stage) => and(IS_OPEN, sql`${stageOf(shipments)} = ${stage}`)),
    query.notStored ? sql`${status} in ('new', 'picked_up')` : undefined,
    given(query.source, (source) => entry(eq(shipmentEntries.source, source))),
    given(query.enteredBy, (userId) => entry(isOrNone(shipmentEntries.userId)(userId))),
    failedBy || failedFrom || failedTo
      ? sql`${id} in (select ${shipmentEvents.shipmentId} from ${shipmentEvents}
          join ${shipments} one on one.id = ${shipmentEvents.shipmentId} where ${failed})`
      : undefined,
    calledBy || calledFrom || calledTo
      ? sql`${id} in (select ${followUpCalls.shipmentId} from ${followUpCalls} where ${and(
          given(calledBy, (actorId) => eq(followUpCalls.actorId, actorId)),
          ...onDays(followUpCalls.at, calledFrom, calledTo),
        )})`
      : undefined,
    given(
      query.sameAs,
      (number) => sql`(${status} <> 'cancelled' and ${shipments.splitFromId} is null and
        coalesce(${shipments.parcelNo}, 1) = 1 and
        (${merchantId}, coalesce(${storeId}, 0), ${recipientPhone}, ${shipments.governorate}) = (
          select one.merchant_id, coalesce(one.store_id, 0), one.recipient_phone, one.governorate
          from ${shipments} one where one.number = ${number}))`,
    ),
  ];
}

/** المبلغ كما يراه السائل، فلا يعرف بالتجربة مبلغاً أُخفي عنه */
function priced(actor: Actor, { minAmount, maxAmount }: Filters): Condition[] {
  const { codAmount } = shipments;
  const seen = visibleAmount(actor);
  return [
    // الأول وحده له فهرس
    given(minAmount, (amount) => and(gte(codAmount, amount), gte(seen, amount))),
    given(maxAmount, (amount) => and(lte(codAmount, amount), lte(seen, amount))),
  ];
}

/** left: ما لم يفحصه الطريق إلى الشحنات بنفسه */
export function wanted(actor: Actor, query: Filters, left = query): Condition[] {
  const { status, direction, deliveredFrom, deliveredTo, endedFrom, endedTo } = query;
  return [
    ...placed(query),
    ...priced(actor, query),
    ...documented(query),
    ...recorded(query),
    given(left.money, moneyIs),
    given(status, (value) => eq(shipments.status, value)),
    given(direction, (value) => eq(shipments.direction, value)),
    query.open ? IS_OPEN : undefined,
    query.mine ? enteredBy(actor) : undefined,
    query.late ? IS_LATE : undefined,
    query.needsArea ? isNull(shipments.areaId) : undefined,
    query.unprinted ? IS_UNPRINTED : undefined,
    query.offHours ? isNotNull(shipments.offHoursAt) : undefined,
    given(query.postponed, (when) => POSTPONED[when]),
    given(
      query.idleDays,
      (days) => sql`(${IS_OPEN}
        and ${shipments.statusChangedAt} < now() - make_interval(days => ${days}))`,
    ),
    // تنبيه المخزن يعتمد الفرع الحالي (atBranchId) وآخر تغيير للمرحلة، لا يوم أول دخول.
    given(query.idleHours, (hours) =>
      and(eq(shipments.status, "at_warehouse"), lt(shipments.statusChangedAt, hoursAgo(hours))),
    ),
    given(query.withCourierHours, withCourierSince),
    given(query.reason, (reason) => eq(shipments.failureReason, reason)),
    given(
      query.reasonId,
      (id) => sql`${shipments.reasonId} in (
        select r.id from reasons r where r.id = ${id} or r.parent_id = ${id})`,
    ),
    given(query.minAttempts, (attempts) => gte(shipments.attempts, attempts)),
    ...onDays(shipments.createdAt, query.createdFrom, query.createdTo),
    ...(deliveredFrom || deliveredTo
      ? [IS_DELIVERED, ...onDays(shipments.statusChangedAt, deliveredFrom, deliveredTo)]
      : []),
    ...(endedFrom || endedTo
      ? [
          sql`${shipments.status} in ('delivered', 'partially_delivered', 'returned')`,
          ...onDays(shipments.statusChangedAt, endedFrom, endedTo),
        ]
      : []),
    ...onDays(shipments.statusChangedAt, query.movedFrom, query.movedTo),
    ...onDays(shipments.wentOutAt, query.outFrom, query.outTo),
    ...onDays(STORED_AT, left.storedFrom, left.storedTo),
  ];
}

const LAST_DAYS = [
  "createdTo",
  "deliveredTo",
  "storedTo",
  "movedTo",
  "endedTo",
  "outTo",
  "failedTo",
  "calledTo",
] as const satisfies (keyof Filters)[];
type Days = Partial<Pick<Filters, "createdFrom" | (typeof LAST_DAYS)[number]>>;
/**
 * القائمة بترتيب الأرقام، والأيام بلا هذا تُبحث بالمرور على كل ما جاء بعدها.
 * الشحنة أُنشئت قبل كل ما حدث لها، فآخر يوم للتسليم أو الحركة حد لأرقامها أيضاً.
 */
export async function numbersOfDays(tx: Tx, filters: Days): Promise<Condition[]> {
  const { createdFrom } = filters;
  const last = LAST_DAYS.map((key) => filters[key])
    .filter((day) => day !== undefined)
    .sort()[0];
  if (createdFrom === undefined && last === undefined) return [];
  const { rows } = await tx.execute<{ after: string | null; before: string | null }>(
    sql`select after, before from shipment_ids_between(
      ${createdFrom === undefined ? null : startOf(createdFrom)},
      ${last === undefined ? null : endOf(last)})`,
  );
  const { after, before } = rows[0] ?? { after: null, before: null };
  return [
    after === null ? undefined : gt(shipments.id, Number(after)),
    before === null ? undefined : lt(shipments.id, Number(before)),
  ];
}
