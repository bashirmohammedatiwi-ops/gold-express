/** شرط كل قائمة من قوائم الراجع، وأين كل شحنة فيها. مكان واحد، فالعدد والقائمة والملف سواء */
import type { ReturnList, ReturnStage } from "@dahab/shared";
import { and, eq, isNotNull, isNull, ne, type SQL, sql } from "drizzle-orm";
import { bags, shipments } from "../../db/schema/index.ts";
import { branchNameOf, IS_OPEN } from "../../lib/scope.ts";
import { IS_MISSING } from "../cases/shipment-cases.ts";
import { IS_ON_ITS_WAY_BACK } from "../handovers/handover-items.ts";

const IS_RETURN = sql`${shipments.direction} = 'return'`;
export const inStoreOf = (branchId: number) =>
  and(IS_RETURN, eq(shipments.status, "at_warehouse"), eq(shipments.currentBranchId, branchId));

/** كيس تُعبأ فيه الآن. يُغلق أولاً، ثم يُحمَّل كله بمسحة واحدة */
const IS_IN_OPEN_BAG = sql`exists (select 1 from ${bags}
  where ${bags.id} = ${shipments.bagId} and ${bags.status} = 'open')`;
/** يُمسح الآن إلى رحلة أو إلى تاجره، فلا شيء يمنعه */
export const IS_READY = sql<boolean>`(not ${IS_MISSING} and not ${IS_IN_OPEN_BAG})`;

/** ما خرج إلى تاجره ينتظر تأكيده، فليس على الرف */
const onShelf = (branchId: number) => and(inStoreOf(branchId), sql`not ${IS_ON_ITS_WAY_BACK}`);
export const isOurs = (branchId: number) => eq(shipments.originBranchId, branchId);
export const isOfAnother = (branchId: number) => ne(shipments.originBranchId, branchId);

export const LISTS: Record<ReturnList, (branchId: number) => SQL | undefined> = {
  in_store: onShelf,
  of_branches: (branchId) => and(onShelf(branchId), isOfAnother(branchId)),
  to_branches: (branchId) => and(onShelf(branchId), isOfAnother(branchId), IS_READY),
  // ومنه ما يمر بنا إلى فرع بعدنا: نستلمه أيضاً
  from_branches: (branchId) =>
    and(IS_RETURN, eq(shipments.status, "in_transit"), eq(shipments.nextBranchId, branchId)),
  to_merchants: (branchId) => and(IS_RETURN, isOurs(branchId), IS_OPEN),
};

export const ofSize = {
  whole: isNull(shipments.splitFromId),
  part: isNotNull(shipments.splitFromId),
};

export const stageAt = (branchId: number) => sql<ReturnStage>`case
  when ${shipments.status} = 'in_transit' then 'on_trip'
  when ${shipments.status} <> 'at_warehouse' then 'with_courier'
  when ${IS_MISSING} then 'missing'
  when ${shipments.currentBranchId} <> ${branchId} then 'other_store'
  when ${IS_ON_ITS_WAY_BACK} then 'with_merchant'
  when ${IS_IN_OPEN_BAG} then 'in_open_bag'
  else 'on_shelf' end`;

export const PLACE = sql<string | null>`case
  when ${shipments.status} <> 'at_warehouse' then ${shipments.holderName}
  when ${shipments.bagId} is not null
    then (select ${bags.code} from ${bags} where ${bags.id} = ${shipments.bagId})
  else ${branchNameOf(shipments.currentBranchId)} end`;
