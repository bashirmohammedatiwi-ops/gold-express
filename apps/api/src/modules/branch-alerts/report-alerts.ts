/** مندوب في خطر أو تعطلت مركبته، ولم يكلمه أحد بعد */
import { COURIER_REPORTS } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { courierReports } from "../../db/schema/index.ts";
import { IS_WAITING } from "../courier-reports/reports.service.ts";
import { counted, type Finding, SHOWN, TOTAL } from "./finding.ts";

export async function waitingReports(tx: Tx, branchId: number): Promise<Finding> {
  const rows = await elevated(tx, () =>
    tx
      .select({
        id: courierReports.courierId,
        name: courierReports.courierName,
        kind: courierReports.kind,
        total: TOTAL,
      })
      .from(courierReports)
      .where(and(eq(courierReports.branchId, branchId), IS_WAITING))
      .orderBy(asc(courierReports.id))
      .limit(SHOWN),
  );
  return counted(
    rows.map(({ id, name, kind, total }) => ({
      ...{ id, total },
      label: `${name}: ${COURIER_REPORTS[kind].label}`,
    })),
  );
}
