/** من يتحمل قيمتها الآن: موظف (ت2)، أو شركة شريكة (ت4)، والباقي علينا */
import type { GoodsBearers } from "@dahab/shared";
import { and, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { elevated, onlyRow, type Tx } from "../../db/client.ts";
import { carrierLines, charges } from "../../db/schema/index.ts";
import type { GoodsRow } from "./goods-file.ts";

type Borne = Omit<GoodsBearers, "cost">;

/** ما حُسب على الشركة وما سقط عنها، فمجموعها ما تتحمله */
const CARRIER_BEARS = ["lost", "lost_relieved", "goods_lost", "goods_sold"] as const;

/** تُقرأ معاً لكل ما في القائمة */
export async function bearersOf(tx: Tx, all: readonly GoodsRow[]): Promise<Map<number, Borne>> {
  if (all.length === 0) return new Map();
  const { employees, carriers } = await elevated(tx, async () => ({
    employees: await tx
      .select({
        caseId: charges.caseId,
        amount: sql<number>`coalesce(${charges.amount}, 0) - ${charges.relieved}`.mapWith(Number),
      })
      .from(charges)
      .where(
        and(
          inArray(
            charges.caseId,
            all.map(({ caseId }) => caseId),
          ),
          isNotNull(charges.owedAt),
        ),
      ),
    carriers: await tx
      .select({
        shipmentId: carrierLines.shipmentId,
        amount: sql<number>`sum(${carrierLines.amount})`.mapWith(Number),
      })
      .from(carrierLines)
      .where(
        and(
          inArray(
            carrierLines.shipmentId,
            all.map(({ shipmentId }) => shipmentId),
          ),
          inArray(carrierLines.kind, CARRIER_BEARS),
          isNull(carrierLines.voidAt),
        ),
      )
      .groupBy(carrierLines.shipmentId),
  }));
  return new Map(
    all.map(({ id, caseId, shipmentId }) => [
      id,
      {
        employee: employees.find((charge) => charge.caseId === caseId)?.amount ?? 0,
        carrier: carriers.find((line) => line.shipmentId === shipmentId)?.amount ?? 0,
      },
    ]),
  );
}

export const borneFor = async (tx: Tx, row: GoodsRow): Promise<Borne> =>
  onlyRow([...(await bearersOf(tx, [row])).values()]);

/** دفعت قيمتها كلها، فالبضاعة لها */
export const isPaidByCarrier = async (tx: Tx, row: GoodsRow): Promise<boolean> =>
  (await borneFor(tx, row)).carrier >= row.cost;
