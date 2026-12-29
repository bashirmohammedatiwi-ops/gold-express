/** التجار */
import { z } from "zod";
import { id, idText, optionalText, phoneSchema, searchText, text } from "./fields.ts";

export const merchantCreateBody = z.object({
  name: text(160, 2),
  phone: phoneSchema,
  branchId: id,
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
    /** لماذا نثق به. فارغ: تاجر كغيره */
    trustReason: optionalText(300),
    /** لماذا لا نتصل بأحد عن شحناته المتعثرة. فارغ: تتابَع كغيرها */
    noFollowUpReason: optionalText(300),
  })
  .partial();
/** حساب آخر للتاجر نفسه ضُم إلى هذا */
const twinSchema = z.object({ id, name: z.string(), phone: z.string() });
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
  /** null: ليس من الموثوقين */
  trustReason: z.string().nullable(),
  /** null: يتابع الموظفون شحناته */
  noFollowUpReason: z.string().nullable(),
  /** ما ضُم إليه. البحث برقم أحدها يجد هذا */
  merged: z.array(twinSchema),
});
export type Merchant = z.infer<typeof merchantSchema>;

/** متجر من متاجر التاجر. يُختار عند إضافة الشحنة، وقد يكون له سعر متفق عليه وحده */
export const storeBody = z.object({
  name: text(160, 2),
  /** تُستلم منه شحناته، وهو فرع المصدر في أسعارها. ومحاسبة التاجر تبقى في فرعه */
  branchId: id,
  address: optionalText(300),
});
export const storeUpdateBody = storeBody.extend({ isActive: z.boolean() }).partial();
export const storeSchema = z.object({
  id,
  name: z.string(),
  branchId: id,
  branchName: z.string(),
  address: z.string().nullable(),
  isActive: z.boolean(),
});
export type Store = z.infer<typeof storeSchema>;

/** طلب نقله إلى قائمة أسعار، أو إلى السعر العام. يسري بعد موافقة شخص ثانٍ */
export const priceListLinkBody = z.object({ priceListId: id.nullable(), reason: text(400, 3) });
export const priceListLinkSchema = z.object({
  id,
  priceListId: id.nullable(),
  priceListName: z.string().nullable(),
  reason: z.string(),
  preparedByName: z.string(),
  preparedAt: z.string(),
  /** في القائمة سعر أقل من المسموح، أو وجهة بلا حد. توافق عليها الإدارة العامة وحدها */
  needsCompany: z.boolean(),
  can: z.object({ approve: z.boolean(), reject: z.boolean() }),
});
export type PriceListLink = z.infer<typeof priceListLinkSchema>;

/** نشاطه: المفتوح الآن، وما أرسله في آخر 30 يوماً */
export const merchantFileSchema = merchantSchema.extend({
  stores: z.array(storeSchema),
  /** الحساب الباقي إذا ضُم هذا إليه */
  mergedInto: twinSchema.nullable(),
  /** ينتظر الموافقة، لمن يحق له رؤية الأسعار */
  pendingPriceList: priceListLinkSchema.nullable(),
  activity: z.object({
    open: z.number().int(),
    sent: z.number().int(),
    delivered: z.number().int(),
    returned: z.number().int(),
    lastShipmentAt: z.string().nullable(),
  }),
});
export type MerchantFile = z.infer<typeof merchantFileSchema>;
/** ما تُصفى به القائمة. الموثوق والمعفى من الفعالين أيضاً */
export const MERCHANT_STATES = ["active", "inactive", "trusted", "no_follow_up"] as const;
export const merchantListQuery = z.object({
  q: searchText,
  status: z.enum(MERCHANT_STATES).optional(),
  pending: z.enum(["price_list"]).optional(),
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const merchantListSchema = z.object({
  items: z.array(merchantSchema),
  nextCursor: z.number().int().nullable(),
});
export type MerchantList = z.infer<typeof merchantListSchema>;
