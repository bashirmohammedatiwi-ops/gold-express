/** دفعنا ثمنها ولم تصل مخزننا خلال سبعة أيام: تُفتح لها قضية، ويقرر فيها إنسان */
import { GOODS_ARRIVE_DAYS } from "@dahab/shared";
import { and, asc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { companyGoods } from "../../db/schema/index.ts";
import { BATCH, drain } from "../../lib/in-turn.ts";
import { openCase } from "../cases/case-file.ts";
import { lockGoods, saveGoods } from "./goods-file.ts";

const IS_LATE = and(
  eq(companyGoods.status, "awaited"),
  isNull(companyGoods.lateCaseId),
  lt(companyGoods.arriveBy, sql`now()`),
);

export function askForLateGoods(db: Db): Promise<void> {
  const page = (after: number) =>
    db.asSystem((tx) =>
      tx
        .select({ id: companyGoods.id })
        .from(companyGoods)
        .where(and(IS_LATE, gt(companyGoods.id, after)))
        .orderBy(asc(companyGoods.id))
        .limit(BATCH),
    );
  return drain(page, ({ id }) =>
    db.asSystem(async (tx) => {
      const { row, shipment } = await lockGoods(tx, eq(companyGoods.id, id));
      if (row.status !== "awaited" || row.lateCaseId !== null) return;
      const lateCaseId = await openCase(tx, {
        ...{ kind: "goods_not_back", branchId: row.branchId, shipmentId: row.shipmentId },
        value: row.cost,
        note: `دفعنا ثمنها ولم تصل المخزن خلال ${GOODS_ARRIVE_DAYS} أيام. رقمها ${shipment.number}`,
        actor: null,
      });
      await saveGoods(tx, id, { lateCaseId });
    }),
  );
}
