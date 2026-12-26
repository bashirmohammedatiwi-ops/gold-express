/** الشريك الاستراتيجي: من نظامه، ومن تطبيق التاجر الذي يُطلب ضمه، ومن لوحتنا */
import { z } from "zod";
import { PARTNER_LIMITS, PARTNER_LINK_STATUSES, PARTNER_PAY_WAYS } from "../partners.ts";
import { id, idText, instant, optionalText, text } from "./fields.ts";
import { phoneCode } from "./merchant-team.ts";
import { merchantCreateBody } from "./merchants.ts";
import { apiPlace } from "./public-api.ts";

/** تاجر من تجار المنصة: من أين نستلم شحناته، وهاتف صاحبه الذي يدخل به تطبيقنا */
export const apiMerchantBody = z.object({
  /** رقمه في نظام الشريك. إرساله مرتين يعيد التاجر نفسه */
  reference: text(60),
  name: merchantCreateBody.shape.name,
  phone: merchantCreateBody.shape.phone,
  province: apiPlace.province,
  area: apiPlace.area.default(null),
  address: optionalText(300).default(null),
  goods_type: merchantCreateBody.shape.goodsType.default(null),
});
export const apiMerchantSchema = z.object({
  /** يُرسل في ترويسة Dahab-Merchant. null حتى يوافق صاحبه */
  id: id.nullable(),
  reference: z.string(),
  name: z.string(),
  status: z.enum(PARTNER_LINK_STATUSES),
  status_text: z.string(),
});
export type ApiMerchant = z.infer<typeof apiMerchantSchema>;
export const apiMerchantsQuery = z.object({
  cursor: idText.optional(),
  /** ليجد تاجراً برقمه في نظامه */
  reference: text(60).optional(),
});
export const apiMerchantsSchema = z.object({
  items: z.array(apiMerchantSchema),
  next: id.nullable(),
});

/** الموافقة تفتح له كل شحنات الحساب وكشوفه، فيؤكدها رمز وصل هاتف صاحبه */
export const partnerAnswerBody = z.object({ agree: z.boolean(), code: phoneCode.optional() });

/** إعداد الشريك. تغيير pays لمن يفتح حساباتهم بعده */
export const partnerBody = z.object({
  pays: z.enum(PARTNER_PAY_WAYS),
  requestsPerMinute: z.number().int().min(1).max(PARTNER_LIMITS.mostRequestsPerMinute),
  isActive: z.boolean(),
});
/** يغير لمن يخرج مال التاجر، فيبقى سببه في السجل */
export const payDirectlyBody = z.object({ note: text(400, 3) });
export const partnerLinkSchema = z.object({
  id,
  merchantId: id,
  name: z.string(),
  reference: z.string(),
  status: z.enum(PARTNER_LINK_STATUSES),
  /** فتح الشريك حسابه، فله سعره */
  isOpened: z.boolean(),
  /** ماله يخرج في كشف الشريك */
  isPaidToPartner: z.boolean(),
  askedAt: instant,
});
export type PartnerLink = z.infer<typeof partnerLinkSchema>;
export const partnerSchema = partnerBody.extend({
  merchants: z.number().int(),
  waiting: z.number().int(),
});
export type Partner = z.infer<typeof partnerSchema>;
/** null لتاجر ليس شريكاً، وهم الأغلب */
export const merchantPartnerSchema = z.object({ partner: partnerSchema.nullable() });
export type MerchantPartner = z.infer<typeof merchantPartnerSchema>;

export const partnerLinksQuery = z.object({ cursor: idText.optional() });
export const partnerLinksSchema = z.object({
  items: z.array(partnerLinkSchema),
  nextCursor: z.number().int().nullable(),
});
