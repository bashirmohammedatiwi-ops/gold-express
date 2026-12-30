/** مندوب يقف عند باب عمله أو في طريقه وينتظر جواباً */
import { COURIER_REPORTS } from "@dahab/shared";
import { and, asc, desc, eq } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { courierReports, deviceRequests, users } from "../../db/schema/index.ts";
import { AWAITS_MANAGER } from "../courier-devices/courier-devices.service.ts";
import { IS_WAITING } from "../courier-reports/reports.service.ts";
import { counted, type Finding, SHOWN, TOTAL } from "./finding.ts";

/** في خطر أو تعطلت مركبته، ولم يكلمه أحد بعد */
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
      .orderBy(desc(eq(courierReports.kind, "danger")), asc(courierReports.id))
      .limit(SHOWN),
  );
  return counted(
    rows.map(({ id, name, kind, total }) => ({
      ...{ id, total },
      label: `${name}: ${COURIER_REPORTS[kind].label}`,
    })),
  );
}

/** مندوب دخل من هاتف جديد ولا يبدأ يومه قبل موافقة المدير */
export async function newDevices(tx: Tx, branchId: number): Promise<Finding> {
  return counted(
    await elevated(tx, () =>
      tx
        .select({ id: deviceRequests.id, label: users.fullName, total: TOTAL })
        .from(deviceRequests)
        .innerJoin(users, eq(users.id, deviceRequests.userId))
        .where(and(eq(users.branchId, branchId), AWAITS_MANAGER))
        .orderBy(asc(deviceRequests.askedAt))
        .limit(SHOWN),
    ),
  );
}
