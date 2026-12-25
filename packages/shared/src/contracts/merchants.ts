/** التجار */
import { z } from "zod";
import { id, idText, optionalText, phoneSchema, searchText, text } from "./fields.ts";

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
/** نشاطه: المفتوح الآن، وما أرسله في آخر 30 يوماً */
export const merchantFileSchema = merchantSchema.extend({
  activity: z.object({
    open: z.number().int(),
    sent: z.number().int(),
    delivered: z.number().int(),
    returned: z.number().int(),
    lastShipmentAt: z.string().nullable(),
  }),
});
export type MerchantFile = z.infer<typeof merchantFileSchema>;
export const merchantListQuery = z.object({
  q: searchText,
  status: z.enum(["active", "inactive"]).optional(),
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const merchantListSchema = z.object({
  items: z.array(merchantSchema),
  nextCursor: z.number().int().nullable(),
});
export type MerchantList = z.infer<typeof merchantListSchema>;
