/**
 * أجر المندوب عن كل تسليم وكل استلام من تاجر. ثلاثة مستويات كأسعار التجار: رقمه هو، ثم فرعه، ثم الشركة.
 * الأقرب إليه يغلب ولو كان أعم، وفي المستوى نفسه يغلب الأدق: المحافظة وموقعها، ثم المحافظة، ثم الموقع.
 */
import { z } from "zod";
import { amount, governorate } from "./contracts/fields.ts";
import { formatNumber } from "./format.ts";
import { GOVERNORATES, type Governorate } from "./governorates.ts";
import { ZONE_NAMES } from "./setup-files.ts";

export const MOST_PAY = 100_000;
const MOST_RATES = 40;

const courierRateSchema = z.object({
  /** null: كل المحافظات */
  governorate: governorate.nullable(),
  /** null: المركز والأطراف */
  isCenter: z.boolean().nullable(),
  fee: amount.max(MOST_PAY, "المبلغ كبير جداً"),
});
export type CourierRate = z.infer<typeof courierRateSchema>;

export const courierRates = z
  .array(courierRateSchema)
  .max(MOST_RATES, `${MOST_RATES} سطراً كحد أقصى`)
  .refine((rates) => rates.every((rate) => rate.governorate !== null || rate.isCenter !== null), {
    message: "اختر محافظة أو موقعاً. وما يسري على الكل يُكتب في العمولة نفسها",
  })
  .refine((rates) => new Set(rates.map(placeOf)).size === rates.length, {
    message: "سطران للمكان نفسه",
  });
const placeOf = ({ governorate, isCenter }: Omit<CourierRate, "fee">) =>
  `${governorate} ${isCenter}`;

/** ما حُدد في مستوى واحد. الفارغ يُؤخذ من الذي بعده */
export interface PayLevel {
  commission?: number | null | undefined;
  rates?: readonly CourierRate[] | undefined;
}
export interface PayPlace {
  governorate: Governorate;
  /** null لشحنة بلا منطقة */
  isCenter: boolean | null;
}

const rateIn = (rates: readonly CourierRate[], to: PayPlace): number | undefined => {
  const find = (governorate: Governorate | null, isCenter: boolean | null) =>
    rates.find((rate) => rate.governorate === governorate && rate.isCenter === isCenter)?.fee;
  const exact = to.isCenter === null ? undefined : find(to.governorate, to.isCenter);
  return (
    exact ??
    find(to.governorate, null) ??
    (to.isCenter === null ? undefined : find(null, to.isCenter))
  );
};

/** المستويات من الأقرب إلى الأعم، وآخرها له رقم دائماً */
export function deliveryPay(levels: readonly PayLevel[], to: PayPlace): number {
  for (const { commission, rates = [] } of levels) {
    const pay = rateIn(rates, to) ?? commission;
    if (pay !== undefined && pay !== null) return pay;
  }
  return 0;
}

const covers = (above: CourierRate, { governorate, isCenter }: CourierRate): boolean =>
  (above.governorate === null || above.governorate === governorate) &&
  (above.isCenter === null || above.isCenter === isCenter);
/** ما يسري من أسطر هذه المستويات معاً، لمن يقرؤها قائمة واحدة */
export function ratesNow(levels: readonly PayLevel[]): CourierRate[] {
  const shown: CourierRate[] = [];
  for (const { commission, rates = [] } of levels) {
    shown.push(...rates.filter((rate) => !shown.some((above) => covers(above, rate))));
    if (commission !== undefined && commission !== null) break;
  }
  return shown;
}

/** «أطراف المحافظة في النجف: 3,000»، كما يُقرأ في السجل وفي الملف */
export const rateText = ({ governorate, isCenter, fee }: CourierRate): string => {
  const zone = isCenter === null ? null : ZONE_NAMES[isCenter ? "center" : "outskirts"];
  const place = governorate && GOVERNORATES[governorate];
  return `${[zone, place].filter(Boolean).join(" في ")}: ${formatNumber(fee)}`;
};
export const ratesText = (rates: readonly CourierRate[]): string | null =>
  rates.map(rateText).join("، ") || null;
