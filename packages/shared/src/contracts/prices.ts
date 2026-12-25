/** الأسعار وقياس أداء الفروع */
import { z } from "zod";
import { amount, governorate, id, idText, instant, text } from "./fields.ts";

export const priceListBody = z.object({ name: text(80, 2) });
export const priceListSchema = z.object({ id, name: z.string(), merchantCount: z.number().int() });
export type PriceList = z.infer<typeof priceListSchema>;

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
export const performanceSchema = z.object({
  origin: z.number().int(),
  destination: z.number().int(),
});
export const quoteSchema = z.object({
  fee: z.number().int(),
  performance: performanceSchema.nullable(),
});
