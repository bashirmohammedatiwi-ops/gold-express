/** ما يجمع خطة التوزيع بالمناطق والإسناد المباشر: ما الجاهز، ومن يعمل، وكم يتسع له */
import { type CourierRow, formatDate, isoDayOf, STATUS_LABELS } from "@dahab/shared";
import { and, eq, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import type { Tx } from "../../db/client.ts";
import { shipments } from "../../db/schema/index.ts";
import { AppError, invalidField } from "../../lib/errors.ts";
import { IN_CARRIER_LIST, type ShipmentRow } from "../shipments/shipment-row.ts";

/** ما يحسب من حمله: ما يبقى معه، وما وُزع عليه */
export const loadOf = ({ held, mustReturn, planned }: CourierRow): number =>
  held - mustReturn + planned;
export const roomOf = (courier: CourierRow): number => Math.max(0, courier.load - loadOf(courier));
export const isWorking = ({ isActive, onLeave }: CourierRow): boolean => isActive && !onLeave;

/** في المخزن، وتُسلَّم من هذا الفرع في هذا اليوم أو قبله، وليست في كيس ولا في قائمة شركة توصيل */
export const readyIn = (branchId: number, day: string): SQL | undefined =>
  and(
    eq(shipments.currentBranchId, branchId),
    eq(shipments.status, "at_warehouse"),
    eq(shipments.direction, "forward"),
    eq(shipments.destinationBranchId, branchId),
    isNull(shipments.bagId),
    sql`not ${IN_CARRIER_LIST}`,
    or(isNull(shipments.postponedTo), lte(shipments.postponedTo, day)),
  );

/** القاعدة نفسها على شحنة واحدة، ولكل شرط سبب يقرؤه من اختارها */
export function assertReady(row: ShipmentRow, branchId: number, day: string): void {
  const refuse = (code: string, message: string) => new AppError(409, code, message);
  if (row.currentBranchId !== branchId) throw refuse("other_branch", "ليست في فرع هذا المندوب");
  if (row.status !== "at_warehouse") {
    throw refuse("not_stored", `ليست في المخزن. حالتها «${STATUS_LABELS[row.status]}»`);
  }
  if (row.direction !== "forward") throw refuse("goes_back", "راجعة إلى تاجرها");
  if (row.destinationBranchId === null) throw refuse("needs_area", "حدد منطقتها أولاً");
  if (row.destinationBranchId !== branchId) {
    throw refuse("not_there_yet", "تُسلَّم من فرع آخر");
  }
  if (row.bagId !== null) throw refuse("in_bag", "داخل كيس. أخرجها منه أولاً");
  if (row.postponedTo !== null && row.postponedTo > day) {
    throw refuse("before_its_date", `موعدها ${formatDate(row.postponedTo)}`);
  }
}

export const lockPlan = (tx: Tx, branchId: number) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('dispatch'), ${branchId})`);

export function assertNotPast(day: string): void {
  if (day < isoDayOf(new Date())) throw invalidField("day", "اختر اليوم أو يوماً قادماً");
}
