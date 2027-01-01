/** عمل التاجر كما يقرؤه: أسعاره، وزبائنه هو، وتقرير أيامه */
import { z } from "zod";
import { REPORT_DAYS } from "../reports.ts";
import { FAILURE_REASON_CODES } from "../shipment.ts";
import { governorate, id, idText, searchText } from "./fields.ts";

const count = z.number().int();

// ─── الأسعار ───

/** بلا متجر: أول متاجره. السعر من فرع المتجر، وقد يكون له اتفاق وحده */
export const ownPricesQuery = z.object({ storeId: idText.optional() });
const price = {
  fee: count,
  /** ما يُدفع إذا رجعت */
  returnFee: count,
  /** سعر اتُّفق عليه معه، لا السعر العام */
  isAgreed: z.boolean(),
};
const priceSchema = z.object(price);
export const ownGovernoratePriceSchema = z.object({
  governorate,
  /** null: لا نوصل إليه الآن */
  center: priceSchema.nullable(),
  outskirts: priceSchema.nullable(),
  /** مناطق سعرها غير سعر مكانها */
  areas: z.array(z.object({ name: z.string(), ...price })),
});
export type OwnGovernoratePrice = z.infer<typeof ownGovernoratePriceSchema>;
export const ownPricesSchema = z.object({
  storeId: id.nullable(),
  storeName: z.string().nullable(),
  /** الفرع الذي يخرج منه */
  branchName: z.string(),
  /** أقرب موعد ينتهي فيه اتفاق من اتفاقاته */
  agreedUntil: z.string().nullable(),
  governorates: z.array(ownGovernoratePriceSchema),
});
export type OwnPrices = z.infer<typeof ownPricesSchema>;
/** أجرة كل منطقة من متجر واحد، يحملها الهاتف ليحسب الصافي وهو بلا إنترنت. مجموعة بالأجرة، فآلاف المناطق بضعة أسعار */
export const ownFeesSchema = z.object({
  storeId: id.nullable(),
  groups: z.array(z.object({ fee: count, areaIds: z.array(id) })),
});
export type OwnFees = z.infer<typeof ownFeesSchema>;

// ─── الزبائن ───

export const ownCustomerListQuery = z.object({
  /** الاسم أو الهاتف */
  q: searchText,
  cursor: z.coerce.number().int().positive().optional(),
});
/** زبون من شحناته هو. لا يُذكر أن غيره من التجار يعرفه */
export const ownCustomerSchema = z.object({
  phone: z.string(),
  name: z.string().nullable(),
  governorate,
  areaName: z.string().nullable(),
  orders: count,
  arrived: count,
  returned: count,
  lastAt: z.string(),
  /** آخر شحنة له، ومنها يُملأ طلب جديد */
  lastNumber: z.string(),
});
export type OwnCustomer = z.infer<typeof ownCustomerSchema>;
export const ownCustomerListSchema = z.object({
  items: z.array(ownCustomerSchema),
  nextCursor: z.number().int().nullable(),
});
export type OwnCustomerList = z.infer<typeof ownCustomerListSchema>;

// ─── التقرير ───

const DAY = 86_400_000;
export const ownBusinessReportQuery = z
  .object({
    /** أيام إضافة الطلبات، ويدخل الأول والأخير */
    from: z.iso.date(),
    to: z.iso.date(),
    storeId: idText.optional(),
  })
  .refine(({ from, to }) => from <= to, { path: ["to"], error: "اليوم الأخير قبل الأول" })
  .refine(({ from, to }) => Date.parse(to) - Date.parse(from) < REPORT_DAYS * DAY, {
    path: ["to"],
    error: `اختر ${REPORT_DAYS} يوماً أو أقل`,
  });

const outcome = {
  /** كل ما أُضيف في هذه الأيام. ما بقي منه غير ما بعده لم ينتهِ بعد */
  created: count,
  arrived: count,
  /** رجع إليه أو في الطريق إليه */
  returned: count,
};
export const ownBusinessReportSchema = z.object({
  ...outcome,
  running: count,
  cancelled: count,
  lost: count,
  /** وصل من كل 100 طلب انتهى. null إذا لم ينته شيء */
  arrivedPerHundred: count.nullable(),
  /** ما دفعه الزبائن. والأجرة والصافي null لمن لا يرى الأجرة */
  collected: count,
  fees: count.nullable(),
  net: count.nullable(),
  /** الأكثر أولاً. reason فارغ لما رجع بلا سبب مسجل */
  reasons: z.array(
    z.object({ reason: z.enum(FAILURE_REASON_CODES).nullable(), text: z.string(), count }),
  ),
  governorates: z.array(z.object({ governorate, ...outcome })),
  channels: z.array(
    z.object({
      channelId: id.nullable(),
      channelName: z.string().nullable(),
      storeName: z.string().nullable(),
      pieces: count,
      collected: count,
      ...outcome,
    }),
  ),
  stores: z.array(
    z.object({ storeId: id.nullable(), storeName: z.string().nullable(), ...outcome }),
  ),
});
export type OwnBusinessReport = z.infer<typeof ownBusinessReportSchema>;
