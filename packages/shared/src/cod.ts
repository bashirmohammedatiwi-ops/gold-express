/** ما يدفعه الزبون عند الاستلام: بالدينار، أو بالدولار، أو بالاثنين معاً */
import { formatMoney } from "./format.ts";

export interface Cod {
  codAmount: number;
  codUsd: number;
}

/** لا يُقبض من الزبون شيء، بأي عملة */
export const isPrepaid = ({ codAmount, codUsd }: Cod): boolean => codAmount === 0 && codUsd === 0;

/** «25,000 د.ع و100 دولار». لمدفوعة مسبقاً يكتب صاحب الجملة كلامه بدلها */
export const codText = ({ codAmount, codUsd }: Cod): string => {
  if (codUsd === 0) return formatMoney(codAmount);
  const dollars = formatMoney(codUsd, "USD");
  return codAmount === 0 ? dollars : `${formatMoney(codAmount)} و${dollars}`;
};

/** الحدود والتعويض تُحسب من قيمة البضاعة بالدينار، والدولار لا سعر له عندنا */
export const USD_NEEDS_VALUE = "اكتب قيمة البضاعة بالدينار، لأن مبلغها بالدولار";
