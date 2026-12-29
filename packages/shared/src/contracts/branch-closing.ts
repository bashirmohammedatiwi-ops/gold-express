/** إغلاق فرع: ما يمنعه، وما يحدث بعده. فرع فيه نقد أو شحنة أو قضية لا يُغلق، فلا أحد يبقى فيه ليكملها */
import { z } from "zod";

/** بترتيب العمل: الشحنات أولاً، فبعدها يأتي النقد ثم مال التجار */
export const CLOSING_REASONS = {
  shipments: {
    label: "شحنات مفتوحة منه أو إليه",
    how: "تُسلَّم أو ترجع إلى تجارها، أو تُنقل إلى فرع آخر",
  },
  passing: {
    label: "شحنات موجودة عنده الآن",
    how: "ما هو لفرع آخر يخرج إليه في رحلة",
  },
  trips: { label: "رحلات لم تنتهِ", how: "تصل وتُطابق شحناتها، أو تُلغى" },
  courier_shipments: {
    label: "مندوبون معهم شحنات",
    how: "يعيدونها إلى المخزن، ويُؤكد رجوعهم",
  },
  courier_cash: { label: "مندوبون معهم نقد", how: "يُعدّ نقدهم أمامهم" },
  transfers: { label: "نقد لم يصل بعد", how: "يُستلم، أو يُلغى إن لم يخرج" },
  payouts: { label: "دفعات تجار لم تنتهِ", how: "يستلمها التاجر، أو تُلغى" },
  boxes: { label: "صناديق فيها نقد", how: "يُورَّد كله إلى الإدارة" },
  merchants: { label: "تجار لهم مال عندنا", how: "تُدفع أرصدتهم، أو يُنقلون إلى فرع آخر" },
  cases: { label: "قضايا مفتوحة", how: "تُحسم وتُغلق" },
} as const satisfies Record<string, { label: string; how: string }>;
export type ClosingReason = keyof typeof CLOSING_REASONS;
export const CLOSING_REASON_CODES = Object.keys(CLOSING_REASONS) as [
  ClosingReason,
  ...ClosingReason[],
];
/** لها قائمة تعرضها بفلاترها نفسها، والبقية تُعرض في شاشة الإغلاق */
export const SHIPMENT_REASONS = ["shipments", "passing"] as const satisfies ClosingReason[];
export type ListedReason = Exclude<ClosingReason, (typeof SHIPMENT_REASONS)[number]>;
export const LISTED_REASONS = CLOSING_REASON_CODES.filter(
  (code) => !(SHIPMENT_REASONS as readonly string[]).includes(code),
) as [ListedReason, ...ListedReason[]];

const amount = z.number().int().nullable();
export const branchClosingSchema = z.object({
  isActive: z.boolean(),
  /** ما يمنع الآن وحده. فارغة: يُغلق */
  reasons: z.array(
    z.object({
      reason: z.enum(CLOSING_REASON_CODES),
      count: z.number().int(),
      /** null حيث لا مبلغ، أو لا يراه من يسأل قبل عدّه */
      amount,
    }),
  ),
  /** من يتأثر بالإغلاق ولا يمنعه */
  staff: z.number().int(),
  merchants: z.number().int(),
});
export type BranchClosing = z.infer<typeof branchClosingSchema>;

export const closingItemsQuery = z.object({
  reason: z.enum(LISTED_REASONS),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const closingItemsSchema = z.object({
  items: z.array(
    z.object({
      /** رقم صاحبه في شاشته: مندوب، أو رحلة، أو تاجر */
      key: z.string(),
      title: z.string(),
      detail: z.string(),
      amount,
    }),
  ),
  count: z.number().int(),
});
export type ClosingItem = z.infer<typeof closingItemsSchema>["items"][number];
