/** أين مال الشحنة: في سطر القائمة، وجوابه الكامل في صفحتها. بلا مبلغ */
import { z } from "zod";
import { DUE_STATES, MONEY_PAPERS, MONEY_PLACE_CODES } from "../shipment-money.ts";
import { id } from "./fields.ts";
import { PAYOUT_STATUSES } from "./payouts.ts";

export const moneyPlace = {
  /** null: لا نقد لها، أو لا يعرفه من يسأل */
  place: z.enum(MONEY_PLACE_CODES).nullable(),
  isMerchantPaid: z.boolean(),
};
/** أين مالها الآن ومن أين مرّ. بلا مبلغ، فيقرؤه من يعدّ النقد أيضاً */
export const shipmentMoneySchema = z.object({
  ...moneyPlace,
  /** null حتى تُسلَّم */
  due: z.enum(DUE_STATES).nullable(),
  /** المندوب أو شركة التوصيل التي عندها النقد */
  holderName: z.string().nullable(),
  /** منذ متى هو في مكانه */
  since: z.string().nullable(),
  /** الفرع الذي سلّمها، وفرع حساب التاجر الذي يدفع له */
  branchName: z.string().nullable(),
  payingBranchName: z.string().nullable(),
  payoutStatus: z.enum(PAYOUT_STATUSES).nullable(),
  papers: z.array(
    z.object({
      kind: z.enum(MONEY_PAPERS),
      id,
      /** من عدّه أو أرسله أو سلّمه */
      by: z.string().nullable(),
      /** لمن يحق له أن يفتح ملفه */
      byId: z.uuid().nullable(),
      at: z.string(),
      /** false: بدأ ولم ينته */
      isDone: z.boolean(),
      /** يحق لمن يقرأ أن يفتحه */
      opens: z.boolean(),
    }),
  ),
});
export type ShipmentMoney = z.infer<typeof shipmentMoneySchema>;
