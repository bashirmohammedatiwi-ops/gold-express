import { z } from "zod";
import { id, idText, optionalText, phoneSchema, searchText, text } from "./contracts.ts";
import { GOVERNORATE_CODES } from "./governorates.ts";
import {
  DIRECTIONS,
  FAILURE_REASON_CODES,
  HOLDER_TYPES,
  isShipmentNumber,
  OPERATION_CODES,
  STATUSES,
} from "./shipment.ts";

/** المبالغ أعداد صحيحة بالدينار */
export const MAX_AMOUNT = 1_000_000_000;
const amount = z
  .number("اكتب المبلغ")
  .int("المبلغ بالدينار بلا كسور")
  .min(0, "المبلغ لا يكون سالباً")
  .max(MAX_AMOUNT, "المبلغ كبير جداً");
const governorate = z.enum(GOVERNORATE_CODES, "اختر المحافظة");

// ─── المناطق ───
export const areaCreateBody = z.object({
  governorate,
  name: text(120, 2),
  /** مركز المحافظة أو أطرافها، والسعر يختلف بينهما */
  isCenter: z.boolean(),
  branchId: id,
});
export const areaUpdateBody = areaCreateBody.extend({ isActive: z.boolean() }).partial();
export const areaSchema = z.object({
  id,
  governorate,
  name: z.string(),
  isCenter: z.boolean(),
  branchId: id,
  branchName: z.string(),
  isActive: z.boolean(),
});
export type Area = z.infer<typeof areaSchema>;

// ─── التجار ───
export const merchantCreateBody = z.object({
  name: text(160, 2),
  phone: phoneSchema,
  branchId: id,
  priceListId: id.nullable(),
  address: optionalText(300),
  goodsType: optionalText(160),
  /** جوابه المسبق: هل يفتح الزبون الطرد قبل الدفع؟ يُملأ به كل طلب جديد */
  allowOpen: z.boolean(),
});
export const merchantUpdateBody = merchantCreateBody
  .extend({
    isActive: z.boolean(),
    /** إلزامي عند الإيقاف */
    stopReason: optionalText(300),
  })
  .partial();
export const merchantSchema = z.object({
  id,
  name: z.string(),
  phone: z.string(),
  branchId: id,
  branchName: z.string(),
  priceListId: id.nullable(),
  priceListName: z.string().nullable(),
  address: z.string().nullable(),
  goodsType: z.string().nullable(),
  allowOpen: z.boolean(),
  isActive: z.boolean(),
  stopReason: z.string().nullable(),
});
export type Merchant = z.infer<typeof merchantSchema>;
export const merchantListQuery = z.object({
  q: searchText,
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const merchantListSchema = z.object({
  items: z.array(merchantSchema),
  nextCursor: z.number().int().nullable(),
});
export type MerchantList = z.infer<typeof merchantListSchema>;

// ─── الأسعار ───
export const priceListBody = z.object({ name: text(80, 2) });
export const priceListSchema = z.object({ id, name: z.string(), merchantCount: z.number().int() });
export type PriceList = z.infer<typeof priceListSchema>;

const instant = z.iso.datetime({ offset: true, message: "التاريخ غير صحيح" });
/**
 * السعر الأقرب للتاجر يفوز: سعره الخاص، ثم قائمته، ثم السعر العام.
 * fee = null ينهي السعر، فيرجع النظام إلى المستوى التالي.
 */
const priceFields = z.object({
  merchantId: id.nullable(),
  priceListId: id.nullable(),
  /** null يعني من أي فرع */
  originBranchId: id.nullable(),
  governorate,
  isCenter: z.boolean(),
  fee: amount.nullable(),
});
const oneOwner = (v: { merchantId: number | null; priceListId: number | null }) =>
  v.merchantId === null || v.priceListId === null;
const ONE_OWNER = { path: ["priceListId"], message: "السعر لتاجر أو لقائمة، وليس للاثنين" };

export const pricePreviewBody = priceFields.refine(oneOwner, ONE_OWNER);
export const priceSetBody = priceFields
  .extend({ effectiveFrom: instant.nullable() })
  .refine(oneOwner, ONE_OWNER);
export const priceSchema = priceFields.extend({ id, effectiveFrom: z.string() });
export type Price = z.infer<typeof priceSchema>;
export const priceListQuery = z.object({
  merchantId: idText.optional(),
  priceListId: idText.optional(),
});
/** أثر السعر المقترح على شحنات آخر 30 يوماً */
export const pricePreviewSchema = z.object({
  shipments: z.number().int(),
  before: z.number().int(),
  after: z.number().int(),
});

/**
 * الأجرة كلها إيراد الشركة، والفروع لا تطلب بعضها شيئاً.
 * هذا رقم داخلي فقط: كم يُحسب من الأجرة لأداء الفرع الذي يوصل، والباقي لأداء فرع المصدر.
 */
export const sharesSetBody = z.object({
  /** null هو الافتراضي لكل الفروع */
  branchId: id.nullable(),
  isCenter: z.boolean(),
  destinationShare: amount,
  effectiveFrom: instant.nullable(),
});
export const sharesSchema = sharesSetBody.extend({ id, effectiveFrom: z.string() });
export type Shares = z.infer<typeof sharesSchema>;

export const quoteBody = z.object({ merchantId: id, areaId: id });
const performanceSchema = z.object({ origin: z.number().int(), destination: z.number().int() });
export const quoteSchema = z.object({
  fee: z.number().int(),
  performance: performanceSchema.nullable(),
});

// ─── الشحنات ───
const shipmentFields = {
  recipientName: optionalText(160),
  recipientPhone: phoneSchema,
  recipientPhone2: phoneSchema.nullable(),
  governorate,
  /** null إذا كان العنوان غير واضح. تُقبل الشحنة وتنتظر تحديد المنطقة */
  areaId: id.nullable(),
  address: text(400, 3),
  /** المبلغ الذي يدفعه الزبون، وفيه الأجرة */
  codAmount: amount,
  /** قيمة البضاعة كما يعلنها التاجر، وعليها يُحسب التعويض إذا ضاعت أو تلفت */
  declaredValue: amount.nullable(),
  pieces: z.number().int().min(1, "قطعة واحدة على الأقل").max(999),
  description: optionalText(300),
  notes: optionalText(400),
  allowOpen: z.boolean(),
};

/** يولده التطبيق لكل عملية، فإذا أُرسلت مرتين لا تُنفذ مرتين */
const requestId = z.uuid();

export const shipmentCreateBody = z.object({
  requestId,
  merchantId: id,
  reference: optionalText(60),
  ...shipmentFields,
});
export type ShipmentInput = z.input<typeof shipmentCreateBody>;
export const shipmentUpdateBody = z.object(shipmentFields).partial();

export const numberParam = z.object({
  number: z.string().refine(isShipmentNumber, "رقم الشحنة غير صحيح"),
});

export const operationBody = z.object({
  requestId,
  operation: z.enum(OPERATION_CODES),
  note: optionalText(400).optional(),
  reason: z.enum(FAILURE_REASON_CODES).optional(),
  postponedTo: z.iso.date().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});

export const shipmentSummarySchema = z.object({
  number: z.string(),
  reference: z.string().nullable(),
  merchantId: id,
  merchantName: z.string(),
  recipientName: z.string().nullable(),
  /** مخفي جزئياً دائماً. كشفه طلب منفصل يُسجل */
  recipientPhone: z.string(),
  governorate,
  areaName: z.string().nullable(),
  originBranchName: z.string(),
  destinationBranchName: z.string().nullable(),
  currentBranchName: z.string(),
  codAmount: z.number().int(),
  status: z.enum(STATUSES),
  direction: z.enum(DIRECTIONS),
  holderType: z.enum(HOLDER_TYPES),
  holderName: z.string().nullable(),
  attempts: z.number().int(),
  failureReason: z.enum(FAILURE_REASON_CODES).nullable(),
  postponedTo: z.string().nullable(),
  createdAt: z.string(),
  statusChangedAt: z.string(),
});
export type ShipmentSummary = z.infer<typeof shipmentSummarySchema>;

export const EVENT_TYPES = ["create", "edit", ...OPERATION_CODES] as const;
export const shipmentEventSchema = z.object({
  id: z.number().int(),
  at: z.string(),
  type: z.enum(EVENT_TYPES),
  status: z.enum(STATUSES),
  actorName: z.string().nullable(),
  branchName: z.string().nullable(),
  reason: z.enum(FAILURE_REASON_CODES).nullable(),
  note: z.string().nullable(),
  details: z.record(z.string(), z.unknown()).nullable(),
});
export type ShipmentEvent = z.infer<typeof shipmentEventSchema>;

export const shipmentSchema = shipmentSummarySchema.extend({
  areaId: id.nullable(),
  address: z.string(),
  hasSecondPhone: z.boolean(),
  declaredValue: z.number().int().nullable(),
  pieces: z.number().int(),
  description: z.string().nullable(),
  notes: z.string().nullable(),
  allowOpen: z.boolean(),
  fee: z.number().int().nullable(),
  /** لمن يحق له رؤية الأسعار فقط */
  performance: performanceSchema.nullable(),
  trackingUrl: z.string(),
  events: z.array(shipmentEventSchema),
  /** ما يستطيع هذا المستخدم فعله الآن */
  operations: z.array(z.enum(OPERATION_CODES)),
  editable: z.enum(["all", "address", "none"]),
});
export type Shipment = z.infer<typeof shipmentSchema>;

export const operationResultSchema = z.object({
  number: z.string(),
  status: z.enum(STATUSES),
  direction: z.enum(DIRECTIONS),
  holderName: z.string().nullable(),
});
export const phonesSchema = z.object({ phone: z.string(), phone2: z.string().nullable() });

export const shipmentListQuery = z.object({
  /** رقم الشحنة أو الوصل أو الهاتف أو اسم التاجر */
  q: searchText,
  status: z.enum(STATUSES).optional(),
  direction: z.enum(DIRECTIONS).optional(),
  merchantId: idText.optional(),
  branchId: idText.optional(),
  /** الموجودة في هذا الفرع الآن، وليس كل ما مر به */
  atBranchId: idText.optional(),
  stationId: idText.optional(),
  /** الشحنات التي بعهدة هذا المندوب الآن */
  courierId: z.uuid().optional(),
  needsArea: z.stringbool().optional(),
  late: z.stringbool().optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
export const shipmentListSchema = z.object({
  items: z.array(shipmentSummarySchema),
  nextCursor: z.number().int().nullable(),
});
export type ShipmentList = z.infer<typeof shipmentListSchema>;

export const labelsQuery = z.object({
  numbers: z
    .string()
    .transform((v) => [...new Set(v.split(","))])
    .refine((v) => v.length <= 100, "100 ملصق كحد أقصى")
    .refine((v) => v.every(isShipmentNumber), "رقم شحنة غير صحيح"),
});
