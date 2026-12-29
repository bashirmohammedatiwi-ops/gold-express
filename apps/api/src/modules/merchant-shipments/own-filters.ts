/** ما يختاره التاجر من شحناته: القسم، أو المكان، أو ما يفتحه عدد من الأعداد */
import {
  type OwnMark,
  type OwnPlace,
  type OwnView,
  type ownShipmentListQuery,
  toLatinDigits,
} from "@dahab/shared";
import {
  and,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  like,
  lt,
  type SQL,
  sql,
} from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { escapeLike, IS_DELIVERED, IS_OPEN, IS_READY, inStoresOf } from "../../lib/scope.ts";
import { endOf, startOf, TODAY } from "../../lib/today.ts";
import { numbersOfDays } from "../shipments/shipment-filters.ts";
import { IS_COMING_BACK, needOf } from "./own-shipment-view.ts";

/** الاسم وجزء الرقم بلا فهرس، فيُبحث بهما في شحنات التاجر الأخيرة وحدها */
const IS_OLD = sql`${shipments.createdAt} < now() - interval '90 days'`;
/** يُقرأ قبل البحث، فبرقم معروف تختار القاعدة فهرسها */
async function lastOldId(tx: Tx, member: Member): Promise<number> {
  const [old] = await tx
    .select({ id: shipments.id })
    .from(shipments)
    .where(and(eq(shipments.merchantId, member.merchantId), IS_OLD))
    .orderBy(desc(shipments.createdAt))
    .limit(1);
  return old?.id ?? 0;
}
const LEAST_DIGITS = 4;
/** ومن يرسل كثيراً لا نقرأ له أكثر منها. تكفي أكبر تاجر شهراً، وتُقرأ في أقل من عُشر ثانية */
const LATEST_SEARCHED = 50_000;

/** اسم الزبون أو جزء من هاتفه. null إذا كُتبت أرقام قليلة لا تدل على أحد */
export async function byPartOfCustomer(tx: Tx, member: Member, q: string): Promise<SQL | null> {
  const text = toLatinDigits(q);
  const compact = text.replace(/[\s-]/g, "");
  const isName = !/^\d+$/.test(compact);
  if (!isName && compact.length < LEAST_DIGITS) return null;
  // تُؤخذ شحناته أولاً ثم يُقرأ النص فيها. ورقم التاجر في select: لو عرفته القاعدة كبيراً لمرت
  // بالأرقام على شحنات غيره كلها، ومن لم يرسل منذ مدة بينه وبين آخرها مليون
  const latest = tx
    .select({
      id: shipments.id,
      name: shipments.recipientName,
      phone: shipments.recipientPhone,
    })
    .from(shipments)
    .where(
      and(
        sql`${shipments.merchantId} = (select ${member.merchantId}::integer)`,
        inStoresOf(member),
        gt(shipments.id, await lastOldId(tx, member)),
      ),
    )
    .orderBy(desc(shipments.id))
    .limit(LATEST_SEARCHED)
    .as("latest");
  const found = tx
    .select({ id: latest.id })
    .from(latest)
    .where(
      isName ? ilike(latest.name, `%${escapeLike(text)}%`) : like(latest.phone, `%${compact}%`),
    );
  return inArray(shipments.id, found);
}

type ListQuery = Omit<z.output<typeof ownShipmentListQuery>, "cursor">;

const IS_GOING = sql`not ${IS_COMING_BACK}`;

export const inView = (member: Member): Record<OwnView, SQL | undefined> => ({
  needs: and(IS_OPEN, sql`${needOf(member)} is not null`),
  running: and(IS_OPEN, IS_GOING),
  returning: and(IS_OPEN, IS_COMING_BACK),
  delivered: IS_DELIVERED,
  ended: inArray(shipments.status, ["returned", "lost", "cancelled"]),
});

/** رجع إلى التاجر أو في الطريق إليه. قسم رجع من طلب وصل ليس طلباً رجع */
export const IS_RETURNED = sql`(${shipments.splitFromId} is null and (
  ${shipments.status} = 'returned' or (${IS_OPEN} and ${IS_COMING_BACK})))`;

/** كما في ownPlace، بشروط القاعدة */
export const IN_PLACE: Record<OwnPlace, SQL | undefined> = {
  yours: and(eq(shipments.status, "new"), IS_GOING),
  company: and(inArray(shipments.status, ["picked_up", "at_warehouse", "in_transit"]), IS_GOING),
  courier: and(eq(shipments.status, "out_for_delivery"), IS_GOING),
  arrived: IS_DELIVERED,
  back: and(IS_OPEN, IS_COMING_BACK),
  ended: inArray(shipments.status, ["returned", "lost", "cancelled"]),
};

export const MARKED: Record<OwnMark, SQL | undefined> = {
  going: IS_READY,
  created: isNull(shipments.splitFromId),
  held_back: and(eq(shipments.status, "new"), sql`${shipments.heldBackAt} is not null`),
  unprinted: and(IS_READY, sql`${shipments.labelPrintedAt} is null`),
  // ما وصل اليوم يُبحث عنه في شحنات آخر 45 يوماً، ولا تبقى مفتوحة بعدها
  today: and(
    sql`${shipments.createdAt} > now() - interval '45 days'`,
    gte(shipments.statusChangedAt, TODAY),
  ),
  returned: IS_RETURNED,
};

export const sectionOf = (member: Member, query: ListQuery): SQL | undefined => {
  if (query.place) return IN_PLACE[query.place];
  return query.mark || query.reason ? undefined : inView(member)[query.view];
};

/** يسري مع البحث أيضاً */
export async function narrowed(
  tx: Tx,
  { mark, reason, storeId, governorate, from, to, channel }: ListQuery,
): Promise<SQL | undefined> {
  return and(
    mark && MARKED[mark],
    reason && eq(shipments.failureReason, reason),
    storeId === undefined ? undefined : eq(shipments.storeId, storeId),
    governorate && eq(shipments.governorate, governorate),
    channel === undefined ? undefined : isNull(shipments.splitFromId),
    channel === "none"
      ? isNull(shipments.channelId)
      : channel === undefined
        ? undefined
        : eq(shipments.channelId, channel),
    from === undefined ? undefined : gte(shipments.createdAt, startOf(from)),
    to === undefined ? undefined : lt(shipments.createdAt, endOf(to)),
    ...(await numbersOfDays(tx, { createdFrom: from, createdTo: to })),
  );
}
