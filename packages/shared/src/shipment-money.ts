/**
 * أين مال الشحنة الآن. لا حالة تُكتب: كل مكان يُستنتج من سطر حق التاجر في الدفتر،
 * ومن إقفال المندوب وتوريد الفرع ودفعة التاجر (العرض delivery_money في القاعدة).
 */
import { DUE_PLACE_LABELS } from "./contracts/payouts.ts";

/** النقد في مكان واحد منها. شحنة بلا نقد لا مكان لمالها */
export const MONEY_PLACES = {
  customer: "عند الزبون",
  courier: "عند المندوب",
  carrier: "عند شركة التوصيل",
  branch: "في صندوق الفرع",
  to_company: "في الطريق إلى الإدارة",
  company: "في صندوق الإدارة",
  to_merchant: "خرج إلى التاجر",
  paid: "دُفع للتاجر",
} as const;
export type MoneyPlace = keyof typeof MONEY_PLACES;
export const MONEY_PLACE_CODES = Object.keys(MONEY_PLACES) as [MoneyPlace, ...MoneyPlace[]];

/** أين حق التاجر عن شحنة سُلّمت، ولو كان نقدها في مكان آخر */
export const DUE_STATES = ["waiting", "available", "held", "reserved", "out", "paid"] as const;
/** مستندات مرّ بها مالها، بترتيب مرورها */
export const MONEY_PAPERS = ["closing", "settlement", "remit", "case", "payout"] as const;
export type MoneyPaper = (typeof MONEY_PAPERS)[number];

const { available, reserved, held } = DUE_PLACE_LABELS;
/** حق التاجر عنها ما لم يُدفع، أينما كان النقد. بأسمائه في حساب التاجر */
export const UNPAID_DUES = { owed: "للتاجر ولم يُدفع", available, reserved, held } as const;
export type UnpaidDue = keyof typeof UNPAID_DUES;

export type MoneyFilter = MoneyPlace | UnpaidDue;
export const MONEY_FILTERS: Record<MoneyFilter, string> = { ...MONEY_PLACES, ...UNPAID_DUES };
export const MONEY_FILTER_CODES = Object.keys(MONEY_FILTERS) as [MoneyFilter, ...MoneyFilter[]];

/** «عند المندوب، ودُفع للتاجر»: التاجر المضمون يأخذ حقه قبل أن يصل نقده */
export const moneyText = ({
  place,
  isMerchantPaid,
}: {
  place: MoneyPlace | null;
  isMerchantPaid: boolean;
}): string | null => {
  if (place === null) return null;
  const text = MONEY_PLACES[place];
  return isMerchantPaid && place !== "paid" ? `${text}، و${MONEY_PLACES.paid}` : text;
};
