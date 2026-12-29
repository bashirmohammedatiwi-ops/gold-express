/** طلبات الاستلام من التاجر، وكشوف العد بينه وبيننا في الاتجاهين */
import { z } from "zod";
import {
  HANDOVER_KIND_CODES,
  HANDOVER_STATUS_CODES,
  PICKUP_MISS_CODES,
  PICKUP_PART_CODES,
  PICKUP_STATUS_CODES,
  RETURN_FLAW_CODES,
} from "../handovers.ts";
import { isShipmentNumber } from "../shipment-number.ts";
import { id, idText, optionalText, text } from "./fields.ts";
import { ownPackingCheckSchema, pickupCheckSchema } from "./pickup-checks.ts";

const time = { day: z.iso.date("اختر اليوم"), part: z.enum(PICKUP_PART_CODES, "اختر الوقت") };
const shipmentNumber = z.string().refine(isShipmentNumber, "رقم شحنة غير صحيح");
const count = z.number().int();

// ─── طلب المندوب ───

export const pickupTimeBody = z.object(time).strict();
export type PickupTimeBody = z.output<typeof pickupTimeBody>;
const asked = {
  /** يولده التطبيق، فإذا أُرسل مرتين لا يُسجل طلبان */
  requestId: z.uuid(),
  storeId: id.nullable(),
  ...time,
  note: optionalText(200),
};
export const ownPickupBody = z.object(asked).strict();
export type OwnPickupBody = z.output<typeof ownPickupBody>;
/** يسجله موظف عندنا لتاجر اتصل بنا */
export const pickupBody = z.object({ ...asked, merchantId: id }).strict();
export type PickupBody = z.output<typeof pickupBody>;
export const pickupCourierBody = z.object({ courierId: z.uuid("اختر المندوب") }).strict();
export const pickupMissBody = z.object({ reason: z.enum(PICKUP_MISS_CODES) }).strict();

export const PICKUP_VIEWS = {
  open: "تنتظر الاستلام",
  late: "متأخرة",
  closed: "انتهت",
} as const;
export type PickupView = keyof typeof PICKUP_VIEWS;
export const pickupListQuery = z.object({
  view: z.enum(Object.keys(PICKUP_VIEWS) as [PickupView, ...PickupView[]]).default("open"),
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export type PickupListQuery = z.output<typeof pickupListQuery>;

export const pickupSchema = z.object({
  id,
  merchantId: id,
  merchantName: z.string(),
  merchantPhone: z.string(),
  storeId: id.nullable(),
  storeName: z.string().nullable(),
  address: z.string().nullable(),
  branchId: id,
  branchName: z.string(),
  day: z.string(),
  part: z.enum(PICKUP_PART_CODES),
  /** الجاهزة عنده الآن. وبعد انتهائه ما أُخذ فعلاً */
  count,
  note: z.string().nullable(),
  status: z.enum(PICKUP_STATUS_CODES),
  isLate: z.boolean(),
  courierId: z.uuid().nullable(),
  courierName: z.string().nullable(),
  /** آخر زيارة لم تنجح */
  missed: z.enum(PICKUP_MISS_CODES).nullable(),
  askedByName: z.string(),
  askedAt: z.string(),
  endedAt: z.string().nullable(),
  handoverId: id.nullable(),
});
export type Pickup = z.infer<typeof pickupSchema>;
export const pickupListSchema = z.object({
  items: z.array(pickupSchema),
  nextCursor: z.number().int().nullable(),
});
export type PickupList = z.infer<typeof pickupListSchema>;

// ─── كشف العد ───

/** المندوب عند التاجر يبدأ العد، بطلب أو بلا طلب */
export const pickupCountBody = z.object({ merchantId: id, storeId: id.nullable() }).strict();
export const handoverCodeBody = z.object({ code: text(120) }).strict();
/** التاجر لا يستعمل التطبيق، فيُكتب اسم من عدّ معنا */
export const handoverReceiverBody = z.object({ receiverName: text(120, 3) }).strict();
export const handoverBackBody = z.object({ note: text(200, 3) }).strict();

const handoverRow = {
  id,
  kind: z.enum(HANDOVER_KIND_CODES),
  status: z.enum(HANDOVER_STATUS_CODES),
  merchantId: id,
  merchantName: z.string(),
  storeId: id.nullable(),
  storeName: z.string().nullable(),
  branchId: id,
  branchName: z.string(),
  courierId: z.uuid().nullable(),
  courierName: z.string().nullable(),
  openedByName: z.string(),
  openedAt: z.string(),
  endedAt: z.string().nullable(),
  /** من أكد من فريق التاجر، أو من عدّ معنا بلا تطبيق */
  confirmedByName: z.string().nullable(),
  byApp: z.boolean().nullable(),
  note: z.string().nullable(),
  count,
  /** قال التاجر إنه لم يستلمها، أو استلمها وفيها مشكلة */
  notReceived: count,
  flawed: count,
};
export const handoverRowSchema = z.object(handoverRow);
export type HandoverRow = z.infer<typeof handoverRowSchema>;
export const handoverItemSchema = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  /** null مخفي حتى يُعدّ نقد المندوب */
  codAmount: count.nullable(),
  flaw: z.enum(RETURN_FLAW_CODES).nullable(),
  note: z.string().nullable(),
});
export type HandoverItem = z.infer<typeof handoverItemSchema>;
export const handoverSchema = z.object({
  ...handoverRow,
  items: z.array(handoverItemSchema),
  /** جاهزة عند التاجر ولم يمسحها المندوب، فتبقى عنده */
  left: z.array(handoverItemSchema),
  /** مُسحت ووقفت خارج العدد حتى يجيب التاجر أو المدير */
  aside: z.array(pickupCheckSchema),
});
export type Handover = z.infer<typeof handoverSchema>;

export const HANDOVER_VIEWS = { open: "مفتوحة", done: "انتهت" } as const;
export type HandoverView = keyof typeof HANDOVER_VIEWS;
export const handoverListQuery = z.object({
  view: z.enum(Object.keys(HANDOVER_VIEWS) as [HandoverView, ...HandoverView[]]).default("open"),
  kind: z.enum(HANDOVER_KIND_CODES).optional(),
  branchId: idText.optional(),
  merchantId: idText.optional(),
  cursor: idText.optional(),
});
export type HandoverListQuery = z.output<typeof handoverListQuery>;
export const handoverListSchema = z.object({
  items: z.array(handoverRowSchema),
  nextCursor: z.number().int().nullable(),
});
export type HandoverList = z.infer<typeof handoverListSchema>;

const errandPlace = {
  merchantName: z.string(),
  storeName: z.string().nullable(),
  phone: z.string(),
  address: z.string().nullable(),
};
export const courierPickupSchema = z.object({
  id,
  merchantId: id,
  storeId: id.nullable(),
  ...errandPlace,
  /** «اليوم بعد الظهر» */
  when: z.string(),
  isLate: z.boolean(),
  isOnWay: z.boolean(),
  /** الجاهزة عنده الآن */
  count,
  note: z.string().nullable(),
});
export const courierCountSchema = z.object({
  id,
  kind: z.enum(HANDOVER_KIND_CODES),
  status: z.enum(HANDOVER_STATUS_CODES),
  ...errandPlace,
  count,
});
/** عمل المندوب مع التجار الآن، كما يحمله هاتفه */
export const courierErrandsSchema = z.object({
  pickups: z.array(courierPickupSchema),
  /** كشوفه المفتوحة: ما يعدّه عند تاجر، ورواجع يحملها إليه */
  counts: z.array(courierCountSchema),
  /** أكد التجار عددها، ولم يمسحها المخزن بعد */
  taken: count,
});
export type CourierErrands = z.infer<typeof courierErrandsSchema>;

// ─── تطبيق التاجر ───

export const ownPickupTimeSchema = z.object({ ...time, label: z.string() });
export type OwnPickupTime = z.infer<typeof ownPickupTimeSchema>;
export const ownPickupSchema = z.object({
  id,
  /** «غداً صباحاً» */
  when: z.string(),
  courierName: z.string().nullable(),
  isOnWay: z.boolean(),
  isLate: z.boolean(),
  /** جاء ولم يستلم، ولماذا */
  missed: z.string().nullable(),
  /** قبل خروج المندوب. بعده يتصل بنا */
  mayChange: z.boolean(),
});
export type OwnPickup = z.infer<typeof ownPickupSchema>;
/** مكان واحد نستلم منه: متجر، أو التاجر نفسه إذا لا متاجر له */
export const ownPickupPlaceSchema = z.object({
  storeId: id.nullable(),
  storeName: z.string().nullable(),
  /** ما سيأخذه المندوب، ومنه ما هو بلا ملصق. وما أبقاه التاجر عنده ليس منه */
  ready: count,
  unprinted: count,
  heldBack: count,
  times: z.array(ownPickupTimeSchema),
  pickup: ownPickupSchema.nullable(),
});
export type OwnPickupPlace = z.infer<typeof ownPickupPlaceSchema>;

/** طرد يعدّه موظف التاجر بكاميرته */
export const ownParcelSchema = z.object({
  number: z.string(),
  recipientName: z.string().nullable(),
  areaName: z.string().nullable(),
  /** كل ما قد يُقرأ عليه: رقمنا، والقديم، ورقم الوصل */
  codes: z.array(z.string()),
  pieces: count,
});
export type OwnParcel = z.infer<typeof ownParcelSchema>;
/** غائب يعني ما لا متجر له */
export const readyParcelsQuery = z.object({ storeId: idText.optional() });
export const ownHandoverItemSchema = z.object({
  ...ownParcelSchema.shape,
  codAmount: count,
  flaw: handoverItemSchema.shape.flaw,
  note: handoverItemSchema.shape.note,
});
export type OwnHandoverItem = z.infer<typeof ownHandoverItemSchema>;
export const ownHandoverRowSchema = z.object({
  id,
  kind: z.enum(HANDOVER_KIND_CODES),
  status: z.enum(HANDOVER_STATUS_CODES),
  storeName: z.string().nullable(),
  courierName: z.string().nullable(),
  count,
  at: z.string(),
  confirmedByName: z.string().nullable(),
  /** أكده أحد من فريقه، لا اسم كُتب بلا تطبيق */
  byApp: z.boolean().nullable(),
  /** أُكد بلا تطبيق، وله أن يعترض حتى هذا الوقت */
  objectBy: z.string().nullable(),
});
export type OwnHandoverRow = z.infer<typeof ownHandoverRowSchema>;
export const ownHandoverSchema = z.object({
  ...ownHandoverRowSchema.shape,
  items: z.array(ownHandoverItemSchema),
  left: z.array(ownHandoverItemSchema),
});
export type OwnHandover = z.infer<typeof ownHandoverSchema>;

/** ما ينتظر من يجهّز ويسلّم الآن */
export const ownHandoverWorkSchema = z.object({
  places: z.array(ownPickupPlaceSchema),
  /** تنتظر تأكيده الآن */
  confirms: z.array(ownHandoverRowSchema),
  /** أمام المندوب الآن، ويسأل عن تغليفها */
  packing: z.array(ownPackingCheckSchema),
  /** رواجع أُكدت بلا تطبيق، وما زال له أن يعترض */
  toCheck: z.array(ownHandoverRowSchema),
  returning: count,
});
export type OwnHandoverWork = z.infer<typeof ownHandoverWorkSchema>;

export const ownHandoverFlawBody = z
  .object({
    number: shipmentNumber,
    flaw: z.enum(RETURN_FLAW_CODES),
    note: optionalText(300),
  })
  .strict();
export type OwnHandoverFlaw = z.output<typeof ownHandoverFlawBody>;
export const ownHandoverAnswerBody = z
  .object({
    /** false: العدد مختلف، فيعيد المندوب العد. للاستلام وحده */
    agrees: z.boolean(),
    /** العدد الذي رآه على شاشته. إذا تغير بعدها يراجعه من جديد */
    count,
    flaws: z.array(ownHandoverFlawBody).max(500),
  })
  .strict();
export type OwnHandoverAnswer = z.output<typeof ownHandoverAnswerBody>;
export const ownHandoverListQuery = z.object({
  kind: z.enum(HANDOVER_KIND_CODES).optional(),
  cursor: idText.optional(),
});
export const ownHandoverListSchema = z.object({
  items: z.array(ownHandoverRowSchema),
  nextCursor: z.number().int().nullable(),
});
export type OwnHandoverList = z.infer<typeof ownHandoverListSchema>;
