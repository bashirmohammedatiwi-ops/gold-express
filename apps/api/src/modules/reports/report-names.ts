/** أسماء صفوف التقرير، من شحنة في كل صف كما كُتبت فيها. فلا نفتح ملف تاجر أو موظف خارج نطاق السائل */
import { inArray, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";

type Name = SQL<string | null>;
/** ما يُقرأ من الشحنة */
export const NAMES = {
  merchant: sql`${shipments.merchantName}`,
  store: sql`${shipments.storeName}`,
  courier: sql`${shipments.courierName}`,
  holder: sql`${shipments.holderName}`,
  toBranch: branch(shipments.destinationBranchId),
  fromBranch: branch(shipments.originBranchId),
  atBranch: branch(shipments.currentBranchId),
  enteredBy: sql`(select e.actor_name from shipment_events e
    where e.shipment_id = ${shipments.id} and e.type = 'create' limit 1)`,
} satisfies Record<string, Name>;

function branch(column: PgColumn): Name {
  return sql`(select d.name from branch_directory d where d.id = ${column})`;
}

/** رقم الشحنة كما يعود من max في القاعدة: نص */
export async function namesFrom(
  tx: Tx,
  samples: string[],
  name: Name,
): Promise<Map<string, { name: string | null; merchant: string }>> {
  if (samples.length === 0) return new Map();
  const rows = await tx
    .select({ id: shipments.id, name, merchant: shipments.merchantName })
    .from(shipments)
    .where(inArray(shipments.id, samples.map(Number)));
  return new Map(rows.map(({ id, ...named }) => [String(id), named]));
}
