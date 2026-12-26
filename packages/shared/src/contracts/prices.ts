/** الأسعار وقياس أداء الفروع */
import { z } from "zod";
import { amount, governorate, id, idText, instant, text } from "./fields.ts";

export const priceListBody = z.object({ name: text(80, 2) });
export const priceListSchema = z.object({ id, name: z.string(), merchantCount: z.number().int() });
export type PriceList = z.infer<typeof priceListSchema>;

/** لا يرتفع سعر على تاجر إلا بعد إشعاره بهذه المدة، ومنها يظهر الاتفاق في «ينتهي قريباً» */
export const PRICE_NOTICE_DAYS = 14;

/** من أين جاءت أجرة الشحنة، بترتيب البحث. أول مستوى فيه سعر للمنطقة يفوز */
export const FEE_SOURCES = [
  "store_agreement",
  "merchant_agreement",
  "partner_agreement",
  "price_list",
  "general",
  "old_system",
] as const;
export type FeeSource = (typeof FEE_SOURCES)[number];
export const FEE_SOURCE_LABELS: Record<FeeSource, string> = {
  store_agreement: "سعر متفق عليه مع المتجر",
  merchant_agreement: "سعر متفق عليه مع التاجر",
  partner_agreement: "سعر متفق عليه مع شريكه",
  price_list: "قائمة أسعار",
  general: "السعر العام",
  old_system: "كما كانت في النظام القديم",
};

/** سعر قائمة أو سعر عام. fee = null ينهيه، فيرجع النظام إلى المستوى التالي */
const priceFields = z.object({
  /** null هو السعر العام */
  priceListId: id.nullable(),
  /** null يعني من أي فرع */
  originBranchId: id.nullable(),
  governorate,
  isCenter: z.boolean(),
  fee: amount.nullable(),
});

export const pricePreviewBody = priceFields;
export const priceSetBody = priceFields.extend({ effectiveFrom: instant.nullable() });
export const priceSchema = priceFields.extend({
  id,
  originBranchName: z.string().nullable(),
  effectiveFrom: z.string(),
});
export type Price = z.infer<typeof priceSchema>;
/** waits: تحت الحد، فينتظر موافقة شخص ثانٍ من الإدارة العامة */
export const priceSetSchema = z.object({ id, waits: z.boolean() });
export const priceRequestSchema = priceSchema.extend({
  priceListId: id,
  priceListName: z.string(),
  fee: z.number().int(),
  preparedByName: z.string(),
  preparedAt: z.string(),
  /** من طلبه لا يوافق عليه */
  isMine: z.boolean(),
});
export type PriceRequest = z.infer<typeof priceRequestSchema>;
export const priceListQuery = z.object({ priceListId: idText.optional() });
/** أقل سعر يوافق عليه مدير الفرع في اتفاق. ما دونه، وما لا حد له، للإدارة العامة */
export const priceFloorBody = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("delivery"),
    /** null لكل الفروع. حد الفرع يغلبه */
    originBranchId: id.nullable(),
    governorate,
    isCenter: z.boolean(),
    minFee: amount,
  }),
  z.object({ kind: z.literal("return"), minFee: amount }),
]);
export const priceFloorSchema = z.object({
  kind: z.enum(["delivery", "return"]),
  originBranchId: id.nullable(),
  originBranchName: z.string().nullable(),
  governorate: governorate.nullable(),
  isCenter: z.boolean().nullable(),
  minFee: z.number().int(),
});
export type PriceFloor = z.infer<typeof priceFloorSchema>;
/** waits: ينزل الحد أو يحدده لأول مرة، فينتظر موافقة شخص ثانٍ. الرفع يسري فوراً */
export const priceFloorSetSchema = z.object({ waits: z.boolean() });
export const floorRequestSchema = priceFloorSchema.extend({
  id,
  /** الحد الذي يعمل الآن. null إذا لم يُحدد حد */
  currentFee: z.number().int().nullable(),
  preparedByName: z.string(),
  preparedAt: z.string(),
  /** من طلبه لا يوافق عليه */
  isMine: z.boolean(),
});
export type FloorRequest = z.infer<typeof floorRequestSchema>;

/** أثر السعر المقترح على شحنات آخر 30 يوماً */
export const pricePreviewSchema = z.object({
  shipments: z.number().int(),
  before: z.number().int(),
  after: z.number().int(),
});
export type PricePreview = z.infer<typeof pricePreviewSchema>;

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
export const sharesSchema = sharesSetBody.extend({
  id,
  branchName: z.string().nullable(),
  effectiveFrom: z.string(),
});
export type Shares = z.infer<typeof sharesSchema>;

export const quoteBody = z.object({ merchantId: id, storeId: id.nullable(), areaId: id });
/** مصدر الأجرة، وتوزيعها في قياس أداء الفرعين */
export const pricingSchema = z.object({
  source: z.enum(FEE_SOURCES),
  agreementId: id.nullable(),
  origin: z.number().int(),
  destination: z.number().int(),
});
export type Pricing = z.infer<typeof pricingSchema>;
export const quoteSchema = z.object({
  fee: z.number().int(),
  /** لمن يحق له رؤية الأسعار فقط */
  pricing: pricingSchema.nullable(),
});
export type Quote = z.infer<typeof quoteSchema>;
