/** الشريك من بوابته: تجاره، وطلبات كل واحد وماله، ونصيبه من أجورنا */
import { z } from "zod";
import { PARTNER_LINK_STATUSES } from "../partners.ts";
import { id, idText, instant, searchText, text } from "./fields.ts";
import { ownMoneySchema } from "./merchant-money.ts";
import { ownShipmentCountsSchema, ownShipmentListQuery } from "./merchant-shipments.ts";
import { apiMerchantBody, commissionMonthSchema, commissionTermsSchema } from "./partners.ts";

const count = z.number().int();

/** من يعمل، ومن ينتظر جواب صاحبه، ومن رفض أو خرج */
export const OWN_MERCHANT_VIEWS = {
  active: "يعملون معك",
  waiting: "ينتظرون الموافقة",
  past: "رفضوا أو خرجوا",
} as const;
export type OwnMerchantView = keyof typeof OWN_MERCHANT_VIEWS;
export const OWN_MERCHANT_VIEW_CODES = Object.keys(OWN_MERCHANT_VIEWS) as [
  OwnMerchantView,
  ...OwnMerchantView[],
];

export const ownMerchantSchema = z.object({
  /** رقم الربط. رقم حسابه عندنا لا يعرفه الشريك قبل موافقته */
  id,
  merchantId: id.nullable(),
  /** كما كتبه الشريك */
  name: z.string(),
  reference: z.string(),
  status: z.enum(PARTNER_LINK_STATUSES),
  askedAt: instant,
  /** ماله يخرج في كشوف الشريك */
  isPaidToPartner: z.boolean(),
  /** طلباته الجارية. null لمن لا يعمل معه الآن، ولمن لا يرى الطلبات */
  running: count.nullable(),
  /** ما لم يُدفع له بعد. null كذلك، ولمن لا يرى المال */
  due: count.nullable(),
});
export type OwnMerchant = z.infer<typeof ownMerchantSchema>;
export const ownMerchantListQuery = z.object({
  view: z.enum(OWN_MERCHANT_VIEW_CODES).default("active"),
  /** اسمه، أو رقمه عند الشريك، أو هاتفه، أو رقم طلب له. معه لا يُنظر إلى view */
  q: searchText,
  cursor: idText.optional(),
});
export const ownMerchantListSchema = z.object({
  items: z.array(ownMerchantSchema),
  nextCursor: count.nullable(),
});
export type OwnMerchantList = z.infer<typeof ownMerchantListSchema>;

/** أول شاشته: كم معه، وما نصيبه */
export const partnerOverviewSchema = z.object({
  active: count,
  waiting: count,
  past: count,
  /** لمن يرى المال وحده */
  commission: z
    .object({
      /** السارية وما يليها وما سبقها، الأحدث أولاً */
      terms: z.array(commissionTermsSchema),
      months: z.array(commissionMonthSchema),
    })
    .nullable(),
});
export type PartnerOverview = z.infer<typeof partnerOverviewSchema>;

/** تاجر واحد. مستلمو ماله وموعد ردنا له هو، فلا يصلان الشريك */
export const ownMerchantFileSchema = z.object({
  merchant: ownMerchantSchema.extend({ merchantId: id }),
  counts: ownShipmentCountsSchema.nullable(),
  money: ownMoneySchema
    .pick({
      ...{ available: true, waiting: true, held: true, reserved: true },
      ...{ owes: true, due: true, expected: true },
    })
    .nullable(),
});
export type OwnMerchantFile = z.infer<typeof ownMerchantFileSchema>;

export const merchantOrdersQuery = ownShipmentListQuery.pick({
  ...{ view: true, place: true, mark: true, q: true, cursor: true },
});

/** تاجر جديد من الشاشة. رقمه عند الشريك اختياري: من لا نظام له يكفيه هاتفه */
export const ownMerchantBody = apiMerchantBody.extend({ reference: text(60).optional() });
