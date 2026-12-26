/** رقم الطلب في نظام التاجر، مع كل ما يخص شحنة: به يعرف أي طلب عنده */
import { inArray } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";

/** لأرقام قُرئت من قبل بصلاحية صاحبها. مفتاح المحاسبة لا يرى الشحنة، ويحتاج رقم طلبها ليطابق كشفه */
export async function referencesOf(
  tx: Tx,
  numbers: readonly string[],
): Promise<Map<string, string | null>> {
  if (numbers.length === 0) return new Map();
  const rows = await elevated(tx, () =>
    tx
      .select({ number: shipments.number, reference: shipments.reference })
      .from(shipments)
      .where(inArray(shipments.number, [...new Set(numbers)])),
  );
  return new Map(rows.map(({ number, reference }) => [number, reference]));
}
