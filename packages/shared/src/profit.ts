/** الربح: ما يزيده وما ينقصه، ومن أي حساب في الدفتر */
import type { AccountKind } from "./money.ts";

/** الأجور تزيد الربح، وما بعدها كلف تنقصه. حساب إيراد أو كلفة جديد يُضاف هنا وفي is_profit في القاعدة */
export const PROFIT_PARTS = {
  fees: { label: "الأجور", accounts: ["fee_revenue"] },
  couriers: { label: "عمولات المندوبين", accounts: ["commission_expense"] },
  carriers: { label: "شركات التوصيل", accounts: ["carrier_expense"] },
  partners: { label: "عمولات الشركاء", accounts: ["partner_expense"] },
  compensations: {
    label: "التعويضات",
    accounts: ["compensation_expense", "compensation_recovery"],
  },
  losses: { label: "فروقات وديون", accounts: ["difference_expense", "bad_debt_expense"] },
  expenses: { label: "المصروفات", accounts: ["operating_expense"] },
} as const satisfies Record<string, { label: string; accounts: readonly AccountKind[] }>;
export type ProfitPart = keyof typeof PROFIT_PARTS;
export const PROFIT_PART_CODES = Object.keys(PROFIT_PARTS) as [ProfitPart, ...ProfitPart[]];

/** الأجور ناقص كل ما بعدها */
export const profitOf = (parts: Record<ProfitPart, number>): number =>
  PROFIT_PART_CODES.reduce(
    (profit, part) => profit + (part === "fees" ? parts[part] : -parts[part]),
    0,
  );

/** يُكتب تحت كل رقم ربح: كل جزء منه يقع في يوم غير يوم غيره */
export const PROFIT_DAYS =
  "الأجور والعمولات بيوم التسليم، والتعويضات والفروقات بيوم قرارها، والمصروفات بيوم دفعها";
