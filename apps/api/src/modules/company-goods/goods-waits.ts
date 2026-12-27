/** لماذا لا تُباع ولا تُتلف الآن: البضاعة دليل ما دام في أمرها كلام مفتوح */
import { BEFORE_DEBT, formatDate } from "@dahab/shared";
import { and, eq, inArray, isNull, ne, not, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { cases, charges, companyGoods, compensations } from "../../db/schema/index.ts";
import type { GoodsRow } from "./goods-file.ts";

/** الأول منها هو ما يُقال */
const WAITS = {
  isObjected: sql`exists (select 1 from ${compensations}
    where ${eq(compensations.id, companyGoods.compensationId)}
      and ${eq(compensations.status, "objected")})`,
  isInCase: sql`exists (select 1 from ${cases} where ${and(
    eq(cases.shipmentId, companyGoods.shipmentId),
    ne(cases.kind, "goods_not_back"),
    isNull(cases.closedAt),
  )})`,
  isCharging: sql`exists (select 1 from ${charges} where ${and(
    eq(charges.caseId, companyGoods.caseId),
    inArray(charges.stage, BEFORE_DEBT),
  )})`,
  isEarly: sql`coalesce(${companyGoods.freeAt} > now(), false)`,
} as const satisfies Record<string, SQL>;

/** لا مانع من بيعها. لما طال بقاؤه بلا قرار */
export const IS_FREE = and(...Object.values(WAITS).map((wait) => not(wait)));

export async function waitsOf(
  tx: Tx,
  all: readonly GoodsRow[],
): Promise<Map<number, string | null>> {
  if (all.length === 0) return new Map();
  const { isObjected, isInCase, isCharging, isEarly } = WAITS;
  const rows = await elevated(tx, () =>
    tx
      .select({
        ...{ id: companyGoods.id, freeAt: companyGoods.freeAt },
        isObjected: sql<boolean>`${isObjected}`,
        isInCase: sql<boolean>`${isInCase}`,
        isCharging: sql<boolean>`${isCharging}`,
        isEarly: sql<boolean>`${isEarly}`,
      })
      .from(companyGoods)
      .where(
        inArray(
          companyGoods.id,
          all.map(({ id }) => id),
        ),
      ),
  );
  return new Map(
    rows.map((row) => {
      if (row.isObjected) return [row.id, "اعتراض تاجرها لم يُحسم بعد"];
      if (row.isInCase) return [row.id, "لها قضية مفتوحة، والبضاعة دليل فيها"];
      if (row.isCharging) return [row.id, "إجراء تحميل موظف قيمتها ما زال مفتوحاً"];
      if (row.isEarly && row.freeAt) {
        return [row.id, `لتاجرها أن يعترض حتى ${formatDate(row.freeAt.toISOString())}`];
      }
      return [row.id, null];
    }),
  );
}
export const whyWaits = async (tx: Tx, row: GoodsRow): Promise<string | null> =>
  (await waitsOf(tx, [row])).get(row.id) ?? null;
