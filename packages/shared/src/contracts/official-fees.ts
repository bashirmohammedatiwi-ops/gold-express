/** الرسوم الرسمية على الشحنات المسلّمة: ما هي، وكم تأخذ من أجورنا كل شهر */
import { z } from "zod";
import { formatMoney, formatNumber } from "../format.ts";
import { id, text } from "./fields.ts";

export const OFFICIAL_FEE_KINDS = {
  per_shipment: "مبلغ عن كل شحنة مسلّمة",
  percent: "نسبة من أجور التسليم",
} as const;
export type OfficialFeeKind = keyof typeof OFFICIAL_FEE_KINDS;
export const OFFICIAL_FEE_KIND_CODES = Object.keys(OFFICIAL_FEE_KINDS) as [
  OfficialFeeKind,
  ...OfficialFeeKind[],
];

const MAX_PER_SHIPMENT = 100_000;
const day = () => z.iso.date("اختر اليوم");

export const officialFeeSchema = z.object({
  id,
  name: z.string(),
  kind: z.enum(OFFICIAL_FEE_KIND_CODES),
  /** دنانير عن الشحنة، أو نسبة من مئة */
  value: z.number(),
  startsOn: z.string(),
  /** آخر يوم يسري فيه. null ما زال يسري */
  endsOn: z.string().nullable(),
});
export type OfficialFee = z.infer<typeof officialFeeSchema>;

export const officialFeeBody = z
  .object({
    name: text(80, 2),
    kind: z.enum(OFFICIAL_FEE_KIND_CODES, "اختر طريقة الحساب"),
    value: z.number("اكتب الرقم").positive("اكتب رقماً أكبر من صفر"),
    startsOn: day(),
  })
  .superRefine(({ kind, value }, ctx) => {
    const refuse = (message: string) => ctx.addIssue({ code: "custom", path: ["value"], message });
    if (kind === "per_shipment") {
      if (!Number.isInteger(value)) refuse("المبلغ بالدينار بلا كسور");
      if (value > MAX_PER_SHIPMENT) refuse(`أكبر مبلغ ${formatNumber(MAX_PER_SHIPMENT)}`);
      return;
    }
    if (value > 100) refuse("النسبة لا تزيد على 100");
    if (Number(value.toFixed(2)) !== value) refuse("رقمان بعد الفاصلة على الأكثر");
  });
export const officialFeeEndBody = z.object({ endsOn: day() });

const officialFeeMonthSchema = z.object({
  /** أول يوم فيه، بصيغة 2026-01-01 */
  month: z.string(),
  delivered: z.number().int(),
  /** أجور تسليم ما سُلّم فيه */
  revenue: z.number().int(),
  /** ما على كل رسم في هذا الشهر. رسم لم يسرِ فيه لا يظهر */
  due: z.array(z.object({ feeId: id, name: z.string(), amount: z.number().int() })),
  /** ما دُفع فعلاً من مصروفات بند «رسوم ومعاملات» */
  paid: z.number().int(),
});
export type OfficialFeeMonth = z.infer<typeof officialFeeMonthSchema>;

export const officialFeesSchema = z.object({
  fees: z.array(officialFeeSchema),
  /** الأحدث أولاً، والشهر الحالي أولها دائماً */
  months: z.array(officialFeeMonthSchema),
});
export type OfficialFees = z.infer<typeof officialFeesSchema>;

export const officialFeeRate = ({ kind, value }: Pick<OfficialFee, "kind" | "value">): string =>
  kind === "percent"
    ? `${formatNumber(value)}% من أجور التسليم`
    : `${formatMoney(value)} عن كل شحنة مسلّمة`;

/** كل ما على الشهر، وما يبقى لنا من أجوره بعده */
export function officialFeeTotals({ revenue, due }: Pick<OfficialFeeMonth, "revenue" | "due">) {
  const owed = due.reduce((sum, { amount }) => sum + amount, 0);
  return { owed, left: revenue - owed };
}
