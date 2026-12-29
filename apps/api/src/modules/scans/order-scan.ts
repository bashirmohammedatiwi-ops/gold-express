/** الخروج مع مندوب قبل الموعد أو قبل بقية الطلب، وما يقرؤه من يمسح طرداً من طلب */
import { formatDate, OPEN_STATUSES, parcelOf, parcelText } from "@dahab/shared";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { branches, scans, shipments } from "../../db/schema/index.ts";
import { IS_OPEN } from "../../lib/scope.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { siblingsOf } from "../shipments/order-parcels.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { refuse } from "./find-parcel.ts";
import type { SessionRow } from "./session.ts";

/** قارئ يقرأ الملصق مرتين في لحظة واحدة لا يُعد مسحة ثانية */
const SECOND_SCAN_MS = 2_000;
const WARNINGS = ["before_its_date", "order_apart"] as const;

/**
 * خروجها يمحو موعدها ويفرق طلبها، فلا تخرج بالخطأ. من يقصد إخراجها يمسحها ثانية. يُسأل بعد الخروج
 * لا قبله، فما يمنعه سبب آخر يظهر سببه أولاً، والرفض هنا يلغيه.
 */
export async function assertMayLeave(tx: Tx, session: SessionRow, row: ShipmentRow) {
  const { today } = await workplaceOf(tx, session.branchId);
  const isEarly = row.postponedTo !== null && row.postponedTo > today;
  const apart = await apartFrom(tx, row, { session, today });
  if (!isEarly && apart.length === 0) return;
  const [warned] = await tx
    .select({ at: scans.at })
    .from(scans)
    .where(
      and(
        eq(scans.sessionId, session.id),
        eq(scans.shipmentId, row.id),
        inArray(scans.refusal, [...WARNINGS]),
      ),
    )
    .orderBy(asc(scans.id))
    .limit(1);
  if (warned && Date.now() - warned.at.getTime() >= SECOND_SCAN_MS) return;
  if (apart.length === 0) {
    const text = `موعدها ${formatDate(row.postponedTo ?? "")}. إذا تخرج اليوم امسحها ثانية`;
    throw refuse("before_its_date", text);
  }
  const place = parcelOf(row);
  const text = [
    `${place ? parcelText(place) : ""}، وليس معه ${apart.join("، و")}`,
    ...(isEarly ? [`وموعده ${formatDate(row.postponedTo ?? "")}`] : []),
    "إذا يخرج وحده امسحه ثانية",
  ];
  throw refuse("order_apart", text.join(". "));
}

const mayGoTogether = ({ status, direction, returnDecidedAt }: ShipmentRow) =>
  OPEN_STATUSES.includes(status) && direction === "forward" && returnDecidedAt === null;

/** بقية الطلب التي لا تخرج معه الآن، وأين كل طرد منها */
async function apartFrom(
  tx: Tx,
  row: ShipmentRow,
  { session, today }: { session: SessionRow; today: string },
): Promise<string[]> {
  const others = (await siblingsOf(tx, row)).filter(mayGoTogether);
  const apart = others.filter(({ status, holderUserId, currentBranchId, postponedTo }) =>
    status === "at_warehouse"
      ? currentBranchId !== session.branchId || (postponedTo !== null && postponedTo > today)
      : status !== "out_for_delivery" || holderUserId !== session.courierId,
  );
  if (apart.length === 0) return [];
  const names = await elevated(tx, () =>
    tx
      .select({ id: branches.id, name: branches.name })
      .from(branches)
      .where(
        inArray(
          branches.id,
          apart.map(({ currentBranchId }) => currentBranchId),
        ),
      ),
  );
  const nameOf = new Map(names.map(({ id, name }) => [id, name]));
  return apart.map((one) => {
    const isHere = one.currentBranchId === session.branchId;
    const where = isHere ? "" : (nameOf.get(one.currentBranchId) ?? "");
    return `الطرد ${one.parcelNo} ${whereIs(one, where)}`;
  });
}

function whereIs({ status, holderName, carrierName, postponedTo }: ShipmentRow, branch: string) {
  switch (status) {
    case "new":
      return "عند التاجر";
    case "picked_up":
      return "مع من استلمه من التاجر";
    case "in_transit":
      return "في الطريق بين الفروع";
    case "out_for_delivery":
      return `مع ${holderName ?? carrierName ?? "مندوب آخر"}`;
    default:
      return branch ? `في ${branch}` : `موعده ${formatDate(postponedTo ?? "")}`;
  }
}

/** اسم الزبون، ولطرد من طلب ترتيبه وما لم يصل بعد إلى مكانه */
export async function withParcel(tx: Tx, row: ShipmentRow): Promise<string> {
  const name = row.recipientName ?? row.merchantName;
  const place = parcelOf(row);
  if (!place) return name;
  const left = (await siblingsOf(tx, row)).filter(
    (one) =>
      mayGoTogether(one) &&
      (one.status !== row.status ||
        one.currentBranchId !== row.currentBranchId ||
        one.holderUserId !== row.holderUserId),
  );
  const rest = left.map(({ parcelNo }) => parcelNo).join(" و");
  return `${name}. ${parcelText(place)}${rest && `، وبقي ${rest}`}`;
}

/** في مخزننا من طلب خرج منه طرد مع هذا المندوب، فيخرج معه */
export const isOfOrderWith = (courierId: string | null) =>
  and(
    sql`${shipments.orderNumber} = any (array(select out.order_number from ${shipments} out
      where out.holder_user_id = ${courierId} and out.order_number is not null
        and out.status = 'out_for_delivery'))`,
    eq(shipments.direction, "forward"),
    IS_OPEN,
    sql`coalesce(${shipments.postponedTo} <= (now() at time zone 'Asia/Baghdad')::date, true)`,
  );
