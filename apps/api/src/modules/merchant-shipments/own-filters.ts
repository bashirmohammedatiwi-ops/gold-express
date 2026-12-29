/** ما يختاره التاجر من شحناته: القسم، أو المكان، أو ما يفتحه عدد من الأعداد */
import type { OwnMark, OwnPlace, OwnView, ownShipmentListQuery } from "@dahab/shared";
import { and, eq, gte, inArray, lt, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { IS_DELIVERED, IS_OPEN, IS_READY } from "../../lib/scope.ts";
import { endOf, startOf, TODAY } from "../../lib/today.ts";
import { numbersOfDays } from "../shipments/shipment-filters.ts";
import { IS_COMING_BACK, needOf } from "./own-shipment-view.ts";

type ListQuery = Omit<z.output<typeof ownShipmentListQuery>, "cursor">;

const IS_GOING = sql`not ${IS_COMING_BACK}`;

export const inView = (member: Member): Record<OwnView, SQL | undefined> => ({
  needs: and(IS_OPEN, sql`${needOf(member)} is not null`),
  running: and(IS_OPEN, IS_GOING),
  returning: and(IS_OPEN, IS_COMING_BACK),
  delivered: IS_DELIVERED,
  ended: inArray(shipments.status, ["returned", "lost", "cancelled"]),
});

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
  held_back: and(eq(shipments.status, "new"), sql`${shipments.heldBackAt} is not null`),
  unprinted: and(IS_READY, sql`${shipments.labelPrintedAt} is null`),
  // ما وصل اليوم يُبحث عنه في شحنات آخر 45 يوماً، ولا تبقى مفتوحة بعدها
  today: and(
    sql`${shipments.createdAt} > now() - interval '45 days'`,
    gte(shipments.statusChangedAt, TODAY),
  ),
};

/** يسري مع البحث أيضاً */
export async function narrowed(
  tx: Tx,
  { mark, storeId, governorate, from, to }: ListQuery,
): Promise<SQL | undefined> {
  return and(
    mark && MARKED[mark],
    storeId === undefined ? undefined : eq(shipments.storeId, storeId),
    governorate && eq(shipments.governorate, governorate),
    from === undefined ? undefined : gte(shipments.createdAt, startOf(from)),
    to === undefined ? undefined : lt(shipments.createdAt, endOf(to)),
    ...(await numbersOfDays(tx, { createdFrom: from, createdTo: to })),
  );
}
