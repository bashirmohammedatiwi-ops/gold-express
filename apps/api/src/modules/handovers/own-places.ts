/** أين يسلّم موظف التاجر ويستلم: متاجره. ومن يرى قسماً منها لا يؤكد عدداً فيه ما لا يراه */
import { seesPart } from "@dahab/shared";
import { and, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { handovers, pickups } from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";

export const worksAtAll = (member: Member): boolean => !seesPart(member);

export function assertAt(member: Member, storeId: number | null): void {
  const isHis =
    member.allStores ||
    (storeId === null ? member.storeIds.length === 0 : member.storeIds.includes(storeId));
  if (!worksAtAll(member) || !isHis) throw notFound("المتجر");
}

export function placesOf(
  member: Member,
  table: typeof handovers | typeof pickups,
): SQL | undefined {
  if (!worksAtAll(member)) return sql`false`;
  const mine = member.allStores
    ? undefined
    : member.storeIds.length > 0
      ? inArray(table.storeId, [...member.storeIds])
      : isNull(table.storeId);
  return and(eq(table.merchantId, member.merchantId), mine);
}
