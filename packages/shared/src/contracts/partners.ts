/** الشريك الاستراتيجي: من نظامه، ومن تطبيق التاجر الذي يُطلب ضمه، ومن لوحتنا */
import { z } from "zod";
import {
  COMMISSION_STATE_CODES,
  COMMISSION_WAYS,
  PARTNER_LIMITS,
  PARTNER_LINK_STATUSES,
  PARTNER_PAY_WAYS,
} from "../partners.ts";
import { amount, id, idText, instant, optionalText, text } from "./fields.ts";
import { ownerProof } from "./merchant-team.ts";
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
export const partnerAnswerBody = z.object({ agree: z.boolean(), code: ownerProof.optional() });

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

/** نصيب الشريك من أجورنا. يسري على ما يُنشأ بعد بدايته، فلا يغيّر شحنة سبقته */
export const commissionBody = z
  .object({
    way: z.enum(COMMISSION_WAYS),
    value: amount.min(1, "اكتب رقماً أكبر من صفر"),
    /** null يبدأ مع الموافقة */
    startsAt: instant.nullable(),
    /** على أي أساس اتفقنا */
    reason: text(400, 3),
  })
  .refine(({ way, value }) => way !== "percent" || value <= 100, {
    path: ["value"],
    message: "النسبة لا تزيد على 100",
  });
export const commissionEndBody = z.object({ note: text(400, 3) });
export const commissionParams = z.object({ id: idText, commissionId: idText });

/** ما يراه الطرفان منها */
export const commissionTermsSchema = z.object({
  id,
  way: z.enum(COMMISSION_WAYS),
  value: z.number().int(),
  state: z.enum(COMMISSION_STATE_CODES),
  /** null تبدأ مع الموافقة */
  startsAt: instant.nullable(),
  endsAt: instant.nullable(),
});
export type CommissionTerms = z.infer<typeof commissionTermsSchema>;
export const partnerCommissionSchema = commissionTermsSchema.extend({
  reason: z.string(),
  preparedByName: z.string(),
  preparedAt: instant,
  decidedByName: z.string().nullable(),
  decidedAt: instant.nullable(),
  decisionNote: z.string().nullable(),
  /** أعدّها القارئ نفسه، فيسحبها ولا يوافق عليها */
  isMine: z.boolean(),
});
export type PartnerCommission = z.infer<typeof partnerCommissionSchema>;
/** ما كسبه الشريك في شهر، بيوم التسليم. الملغى مخصوم منه */
export const commissionMonthSchema = z.object({
  month: z.iso.date(),
  shipments: z.number().int(),
  amount: z.number().int(),
});
export type CommissionMonth = z.infer<typeof commissionMonthSchema>;
export const partnerCommissionsSchema = z.object({
  /** الأحدث أولاً */
  items: z.array(partnerCommissionSchema),
  months: z.array(commissionMonthSchema),
});
export type PartnerCommissions = z.infer<typeof partnerCommissionsSchema>;
/** ما ينتظر شخصاً ثانياً عند كل الشركاء */
export const waitingCommissionsSchema = z.array(
  z.object({ id, partnerId: id, partnerName: z.string(), isMine: z.boolean() }),
);
export type WaitingCommission = z.infer<typeof waitingCommissionsSchema>[number];
