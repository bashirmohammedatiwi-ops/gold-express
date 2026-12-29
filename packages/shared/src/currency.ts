/** العملتان. مبالغ كل عملة وحدها دائماً: لا سعر صرف في الحسابات، ولا مجموع يضم الاثنتين */
import { z } from "zod";

export const CURRENCIES = ["IQD", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];
export const CURRENCY_LABELS: Record<Currency, string> = { IQD: "الدينار", USD: "الدولار" };
export const CURRENCY_UNITS: Record<Currency, string> = { IQD: "د.ع", USD: "دولار" };

/** عملة ما يُطلب. من لا يذكرها يقصد الدينار */
export const currencyQuery = z.object({ currency: z.enum(CURRENCIES).default("IQD") });
