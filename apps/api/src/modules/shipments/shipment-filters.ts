/** ما يختاره المستخدم في فلاتر الشحنات، شرطاً شرطاً */
import { addDays } from "@dahab/shared";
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
import { shipmentEvents, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { visibleAmount } from "../../lib/hidden-cash.ts";
import { branchIdsOfRegion, IS_DELIVERED, IS_LATE, IS_OPEN } from "../../lib/scope.ts";
import type { Filters } from "./shipment-paths.ts";

type Condition = SQL | undefined;

const given = <T>(value: T | undefined, condition: (value: T) => Condition): Condition =>
  value === undefined ? undefined : condition(value);

/** بداية هذا اليوم في بغداد */
const startOf = (day: string) => sql`(${day}::date::timestamp at time zone 'Asia/Baghdad')`;
const endOf = (day: string) => startOf(addDays(day, 1));
export const onDays = (column: PgColumn, from: string | undefined, to: string | undefined) => [
  given(from, (day) => gte(column, startOf(day))),
  given(to, (day) => lt(column, endOf(day))),
];

const BAGHDAD_DAY = sql`(now() at time zone 'Asia/Baghdad')::date`;
/** الموعد يبقى مكتوباً بعد أن تنتهي الشحنة، ولا يعني شيئاً */
const POSTPONED: Record<NonNullable<Filters["postponed"]>, SQL> = {
  past: sql`(${IS_OPEN} and ${shipments.postponedTo} < ${BAGHDAD_DAY})`,
  today: sql`(${IS_OPEN} and ${shipments.postponedTo} = ${BAGHDAD_DAY})`,
  later: sql`(${IS_OPEN} and ${shipments.postponedTo} > ${BAGHDAD_DAY})`,
};

/** ما يُدخل الشحنة مخزن فرع. غيرها قد يكتبه موظف فرع آخر وهي ليست عنده */
const enteredStoreOf = (branchId: number) =>
  sql`exists (select from ${shipmentEvents} e where e.shipment_id = ${shipments.id}
    and e.branch_id = ${branchId} and e.type in ('warehouse_in', 'arrive', 'back_to_warehouse'))`;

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
    given(query.courierId, (id) => eq(shipments.holderUserId, id)),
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

export function wanted(actor: Actor, query: Filters): Condition[] {
  const { status, direction, deliveredFrom, deliveredTo } = query;
  return [
    ...placed(query),
    ...priced(actor, query),
    given(status, (value) => eq(shipments.status, value)),
    given(direction, (value) => eq(shipments.direction, value)),
    query.open ? IS_OPEN : undefined,
    query.late ? IS_LATE : undefined,
    query.needsArea ? isNull(shipments.areaId) : undefined,
    query.offHours ? isNotNull(shipments.offHoursAt) : undefined,
    given(query.postponed, (when) => POSTPONED[when]),
    given(
      query.idleDays,
      (days) => sql`(${IS_OPEN}
        and ${shipments.statusChangedAt} < now() - make_interval(days => ${days}))`,
    ),
    given(query.withCourierHours, withCourierSince),
    given(query.reason, (reason) => eq(shipments.failureReason, reason)),
    given(query.minAttempts, (attempts) => gte(shipments.attempts, attempts)),
    ...onDays(shipments.createdAt, query.createdFrom, query.createdTo),
    ...(deliveredFrom || deliveredTo
      ? [IS_DELIVERED, ...onDays(shipments.statusChangedAt, deliveredFrom, deliveredTo)]
      : []),
  ];
}

/**
 * القائمة بترتيب الأرقام، والأيام بلا هذا تُبحث بالمرور على كل ما جاء بعدها.
 * الشحنة أُنشئت قبل تسليمها، فآخر يوم للتسليم حد لأرقامها أيضاً.
 */
export async function numbersOfDays(
  tx: Tx,
  {
    createdFrom,
    createdTo,
    deliveredTo,
  }: Pick<Filters, "createdFrom" | "createdTo" | "deliveredTo">,
): Promise<Condition[]> {
  const last = [createdTo, deliveredTo].filter((day) => day !== undefined).sort()[0];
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
