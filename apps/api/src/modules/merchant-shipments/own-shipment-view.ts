/** الشحنة كما يراها التاجر. ما يجري بيننا في الفرع لا يظهر له، والأجرة لمن يحق له */
import {
  backText,
  type ComesBack,
  customerText,
  eventReason,
  FEE_PAID,
  formatDate,
  formatMoney,
  isoDayOf,
  isWithUs,
  mayReportShipment,
  memberCan,
  type OwnNeed,
  type OwnShipment,
  type OwnShipmentStep,
  type OwnShipmentSummary,
  ownStage,
  ownState,
  PHOTO_LIMITS,
  parcelOf,
  postponeUntil,
  reasonShown,
} from "@dahab/shared";
import { and, asc, eq, gte, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { areas, merchantMembers, shipmentEvents, shipments } from "../../db/schema/index.ts";
import { notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { branchNameOf, IS_OPEN, shipmentsOfMember } from "../../lib/scope.ts";
import { rulesAtBranch } from "../../lib/workplace.ts";
import { needsAmountAnswer, ownAmountOf } from "../amounts/own-amount-view.ts";
import { ownChangesOf } from "../changes/own-change-view.ts";
import { dueOfShipment } from "../merchant-money/own-payout-view.ts";
import { goodsOf } from "../merchant-shop/shipment-goods.ts";
import { feePaidBy } from "../money/fee-paid.ts";
import { returnOwed } from "../money/shipment-money.ts";
import { siblingsOf } from "../shipments/order-parcels.ts";
import type { ShipmentRow } from "../shipments/shipment-row.ts";
import { isHeldBack, NEXT_FACTS, placedOf } from "./own-next.ts";
import { parcelPhotosOf } from "./parcel-photos.ts";

export const IS_COMING_BACK = sql`(${shipments.direction} = 'return'
  or ${shipments.returnDecidedAt} is not null)`;

/**
 * ما توقفت عليه وينتظر التاجر. الرقم الخطأ ينتهي بتصحيحه، والعنوان يُمسح تعثره عند تغييره.
 * المبلغ الأقل من الأجرة يُعرض لمن يراها فقط، قبل الاستلام.
 */
export const needOf = (member: Member): SQL<OwnNeed | null> => sql<OwnNeed | null>`case
  when not ${IS_OPEN} or ${IS_COMING_BACK} then null
  when ${needsAmountAnswer(member)} then 'amount'
  when exists (select 1 from shipment_changes c where c.shipment_id = "shipments"."id"
    and c.status = 'stuck' and c.asker = 'merchant') then 'answer'
  when ${shipments.failureReason} = 'wrong_number' and not exists (
    select 1 from shipment_changes c where c.shipment_id = "shipments"."id"
      and c.kind in ('phone', 'phone2') and c.status not in ('refused', 'withdrawn')
      and c.created_at > ${shipments.attemptFailedAt}) then 'phone'
  when ${shipments.addressFailedAt} is not null then 'address'
  when ${memberCan(member, "fee.read")} and ${shipments.status} = 'new'
    and ${shipments.codAmount} > 0 and ${shipments.codAmount} < ${shipments.fee} then 'below_fee'
end`;

export const summaryFor = (member: Member) => ({
  row: shipments,
  areaName: areas.name,
  need: needOf(member),
  ...NEXT_FACTS,
});
interface Found {
  row: ShipmentRow;
  areaName: string | null;
  need: OwnNeed | null;
  count: "counting" | "confirming" | null;
  isPickupAsked: boolean;
}

const placeFacts = ({ status, direction, returnDecidedAt }: ShipmentRow) => ({
  ...{ status, direction, returnDecided: returnDecidedAt !== null },
});
const stateOf = (row: ShipmentRow, need: OwnNeed | null) =>
  ownState({
    ...placeFacts(row),
    failureReason: row.attemptFailedAt && row.failureReason,
    reasonText: row.reasonText,
    need,
    isPostponed: row.postponedTo !== null,
    isHeldBack: isHeldBack(row),
  });

export function toOwnSummary(
  member: Member,
  { row, areaName, need, ...facts }: Found,
): OwnShipmentSummary {
  const isWithCourier = row.status === "out_for_delivery" && row.returnDecidedAt === null;
  return {
    number: row.number,
    reference: row.reference,
    oldNumber: row.oldNumber,
    fragile: row.fragile,
    parcelSize: row.parcelSize,
    recipientName: row.recipientName,
    recipientPhone: row.recipientPhone,
    governorate: row.governorate,
    areaName,
    storeName: row.storeName,
    codAmount: row.codAmount,
    ...stateOf(row, need),
    ...placedOf(member, row, { ...facts, need }),
    stage: ownStage(placeFacts(row)),
    need,
    postponedTo: row.postponedTo,
    courierName: isWithCourier ? row.holderName : null,
    parcel: parcelOf(row),
    createdAt: row.createdAt.toISOString(),
    statusChangedAt: row.statusChangedAt.toISOString(),
  };
}

/** من يطبع الملصق: من يكتب الشحنة، ومن يجهّزها */
export const PRINTERS = ["shipments.create", "shipments.handover"] as const;

export const mayEdit = (member: Member, row: ShipmentRow): boolean =>
  row.status === "new" && memberCan(member, "shipments.create");

type EventRow = typeof shipmentEvents.$inferSelect;
const isFeeAlone = (details: EventRow["details"]): boolean =>
  Object.keys(details?.after ?? {}).join() === "fee";
const isMoreParcels = (details: EventRow["details"]): boolean =>
  Object.keys(details?.after ?? {}).join() === "parcelCount";
const STEPS: Partial<Record<EventRow["type"], (event: EventRow) => string | null>> = {
  create: () => "أُنشئت",
  // أجرة الطلب انتقلت بين طروده، ولم يعدّل أحد شيئاً
  edit: ({ details }) => {
    if (isFeeAlone(details)) return null;
    return isMoreParcels(details) ? "أُضيف طرد إلى الطلب" : "عُدّلت بياناتها";
  },
  change: ({ details }) => changed(details),
  cancel: () => "أُلغيت",
  pick_up: () => "استلمناها منك",
  warehouse_in: () => "دخلت المخزن",
  load_transfer: () => "غادرت الفرع",
  arrive: () => "وصلت الفرع",
  go_out: () => "خرجت للتوصيل",
  give_to_carrier: () => "خرجت للتوصيل",
  fail_attempt: (event) =>
    `لم تُسلَّم: ${eventReason(event) ?? ""}${event.details?.feePaid ? `، و${FEE_PAID}` : ""}`,
  postpone: (event) => postponedTo(event),
  set_date: (event) => postponedTo(event),
  split: ({ details }) => `رجعت من شحنتك ${details?.from}`,
  deliver: ({ status, details }) =>
    status === "partially_delivered"
      ? `سُلّمت، ويرجع إليك ${backText(details?.back as ComesBack)}`
      : "سُلّمت",
  force_deliver: () => "سُلّمت",
  correct_delivery: () => "صُحّح تسليمها، ولم تُسلَّم بعد",
  cancel_delivery: () => "أُلغي تسليمها، ورجعت إلى المخزن",
  take_back: ({ details }) =>
    `أرجع الزبون بعد تسليمها ${backText(details?.back as ComesBack)}، ويرجع إليك`,
  back_to_warehouse: () => "رجعت إلى المخزن",
  confirm_return: () => "تأكد أنها راجعة",
  resend: () => "تُرسل من جديد",
  return_to_merchant: () => "رجعت إليك",
  declare_lost: () => "أُعلنت مفقودة أو تالفة",
  recover: () => "وُجدت",
};
function changed(details: EventRow["details"]): string {
  const { codAmount } = (details?.after ?? {}) as { codAmount?: number };
  return codAmount === undefined ? "تغيرت بطلب" : `صار مبلغها ${formatMoney(codAmount)}`;
}
const postponedTo = ({ details }: EventRow): string =>
  typeof details?.postponedTo === "string"
    ? `موعدها ${formatDate(details.postponedTo)}`
    : "تغير موعدها";

export async function stepsOf(tx: Tx, row: ShipmentRow): Promise<OwnShipmentStep[]> {
  const events = await tx
    .select({
      event: shipmentEvents,
      branchName: branchNameOf(shipmentEvents.branchId),
      memberName: merchantMembers.fullName,
    })
    .from(shipmentEvents)
    .leftJoin(merchantMembers, eq(merchantMembers.id, shipmentEvents.memberId))
    // يحصر القراءة في أقسام ما بعد إنشائها
    .where(and(eq(shipmentEvents.shipmentId, row.id), gte(shipmentEvents.at, row.createdAt)))
    .orderBy(asc(shipmentEvents.id));
  return events.flatMap(({ event, branchName, memberName }) => {
    const title = STEPS[event.type]?.(event);
    return title ? [{ at: event.at.toISOString(), title, by: memberName ?? branchName }] : [];
  });
}

/** قبل اعتماد المعاملة لا أحد آخر يستطيع طلب تغيير أو إضافة صورة لهذه الشحنة.
 * من يستطيع التعديل المباشر لا تُعرض له خيارات الطلب، لكنه يحتاج مهلة التأجيل نفسها.
 */
async function atCreation(
  tx: Tx,
  row: ShipmentRow,
): Promise<Pick<OwnShipment, "changes" | "options" | "dates" | "amount">> {
  const rules = await elevated(tx, () => rulesAtBranch(tx, row.currentBranchId));
  const today = isoDayOf(new Date());
  return {
    changes: [],
    options: [],
    dates: { from: today, until: postponeUntil(row, { rules, today }) },
    amount: { mayAsk: false, ask: null, text: null, tone: "plain" },
  };
}

/** ما رجع أو يرجع: أول ما يسأل عنه صاحبه «لماذا؟»، ثم «كم عليّ؟» */
async function backOf(tx: Tx, member: Member, row: ShipmentRow): Promise<OwnShipment["back"]> {
  const isBack = row.direction === "return" || row.returnDecidedAt !== null;
  if (!isBack || row.status === "cancelled" || row.status === "lost") return null;
  const seesFee = memberCan(member, "fee.read");
  return {
    why: reasonShown(row),
    paidByCustomer: seesFee ? await feePaidBy(tx, row.id) : null,
    owed: seesFee ? await returnOwed(tx, row) : null,
    isCharged: row.status === "returned",
  };
}

export async function viewOwnShipment(
  tx: Tx,
  member: Member,
  number: string,
  trackingBase: string,
  newPlainId?: number,
): Promise<OwnShipment> {
  const [found] = await tx
    .select(summaryFor(member))
    .from(shipments)
    .leftJoin(areas, eq(areas.id, shipments.areaId))
    .where(and(eq(shipments.number, number), shipmentsOfMember(member)));
  if (!found) throw notFound("الشحنة");
  const { row } = found;
  const summary = toOwnSummary(member, found);
  const fee = memberCan(member, "fee.read") ? row.fee : null;
  const mayPrint = row.status === "new" && PRINTERS.some((power) => memberCan(member, power));
  const editable = mayEdit(member, row);
  const fresh = editable && row.id === newPlainId;
  const taken = fresh ? [] : await parcelPhotosOf(tx, row.id);
  const back = await backOf(tx, member, row);
  return {
    ...summary,
    storeId: row.storeId,
    channelId: row.channelId,
    channelName: row.channelName,
    areaId: row.areaId,
    address: row.address,
    recipientPhone2: row.recipientPhone2,
    declaredValue: row.declaredValue,
    pieces: row.pieces,
    description: row.description,
    goods: fresh ? [] : await goodsOf(tx, row),
    notes: row.notes,
    allowOpen: row.allowOpen,
    fee,
    net: fee === null ? null : row.codAmount - fee,
    siblings: (await siblingsOf(tx, row)).map((one) => ({
      ...{ number: one.number, no: one.parcelNo ?? 0, status: one.status },
      title: stateOf(one, null).title,
      codAmount: one.codAmount,
      fee: memberCan(member, "fee.read") ? one.fee : null,
    })),
    steps: await stepsOf(tx, row),
    customerText: customerText({
      ...summary,
      merchantName: member.merchantName,
      status: row.status,
      isComingBack: row.direction === "return" || row.returnDecidedAt !== null,
      day: row.postponedTo && formatDate(row.postponedTo),
      link: `${trackingBase}${row.trackingToken}`,
    }),
    back,
    due: summary.place === "arrived" ? await dueOfShipment(tx, member, row.id) : null,
    mayEdit: editable,
    mayReport: isWithUs(row.status) && mayReportShipment(member),
    mayPrint,
    photos: taken,
    mayPhoto: mayPrint && taken.length < PHOTO_LIMITS.perParcel,
    ...(fresh
      ? await atCreation(tx, row)
      : {
          ...(await ownChangesOf(tx, member, row, editable)),
          amount: await ownAmountOf(tx, member, row),
        }),
  };
}
