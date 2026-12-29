/** الفحص المالي كل ليلة. فشل أي بند يظهر للإدارة ومعه أرقام ما فيه الخلل */
import { z } from "zod";

export const LEDGER_CHECKS = {
  zero_sum: "مجموع كل القيود صفر",
  account_moves: "رصيد كل حساب مجموع حركاته",
  day_sums: "حركة كل حساب في كل يوم هي ما في الدفتر",
  profit_sums: "ربح كل فرع هو ما في حسابات الإيراد والكلفة",
  courier_cash: "ذمة كل مندوب نقد شحناته التي لم تُعدّ",
  commissions: "لا مندوب أخذ عمولة أكثر مما كسب",
  merchant_dues: "مستحق كل تاجر مجموع شحناته التي لم تُدفع",
  one_delivery: "لكل شحنة مسلّمة قيد قبض واحد",
  payout_lines: "مبلغ كل دفعة مجموع شحناتها",
  early_pay: "ما دُفع قبل وصول نقده موافق عليه وضمن سقفه",
  advances: "الباقي من كل سلفة ما صُرف ناقص ما سُدد، والمجموع ضمن حد الشركة",
  differences: "كل فرق نقد له قضية مفتوحة باسم شخص",
  employee_debts: "ذمة كل موظف ما بقي من الخصم عليه",
  deposits: "كل أمانة زبون لها قضية مفتوحة",
  compensations: "مصروف التعويض يساوي ما دخل مستحق التجار",
  in_transit: "كل نقد في الطريق له نقل أو دفعة باسم حاملها",
  openings: "ما دخل كل فرع يوم نقله هو ما وافقت عليه الإدارة",
  carriers: "حساب كل شركة توصيل مجموع ما لم يُسوَّ معها",
  boxes: "كل صندوق يساوي آخر جرد مع حركاته بعده",
} as const;
export type LedgerCheckCode = keyof typeof LEDGER_CHECKS;
export const LEDGER_CHECK_CODES = Object.keys(LEDGER_CHECKS) as [
  LedgerCheckCode,
  ...LedgerCheckCode[],
];

export const ledgerCheckResultSchema = z.object({
  code: z.enum(LEDGER_CHECK_CODES),
  failures: z.number().int(),
  /** أول ما ظهر فيه الخلل */
  first: z.array(z.object({ label: z.string(), expected: z.number(), actual: z.number() })),
});
export type LedgerCheckResult = z.infer<typeof ledgerCheckResultSchema>;

export const ledgerCheckSchema = z.object({
  day: z.string(),
  finishedAt: z.string(),
  failures: z.number().int(),
  results: z.array(ledgerCheckResultSchema),
});
export type LedgerCheck = z.infer<typeof ledgerCheckSchema>;
/** آخر شهر، والأحدث أولاً */
export const ledgerCheckListSchema = z.array(ledgerCheckSchema);
