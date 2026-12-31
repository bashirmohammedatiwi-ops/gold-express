import {
  aliasedTable,
  and,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  notExists,
  or,
  sql,
} from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { merchantDues } from "../../db/schema/index.ts";

/** إذا دُفع حق التاجر يبقى سطره، ويُكتب إلغاؤه في سطر بعده. at: هل كان قائماً في تلك اللحظة */
export function deliveryStands(tx: Tx, at?: Date) {
  const undone = aliasedTable(merchantDues, "undone");
  const reversed = tx
    .select({ id: undone.id })
    .from(undone)
    .where(
      and(
        eq(undone.shipmentId, merchantDues.shipmentId),
        inArray(undone.kind, ["delivery_undone", "delivery_cancelled"]),
        gt(undone.id, merchantDues.id),
        at && lt(undone.at, at),
      ),
    );
  const isKept = at
    ? or(isNull(merchantDues.voidAt), gte(merchantDues.voidAt, at))
    : isNull(merchantDues.voidAt);
  return sql<boolean>`${isKept} and ${notExists(reversed)}`;
}
