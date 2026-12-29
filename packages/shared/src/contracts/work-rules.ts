/** أرقام عمل الفروع وعطلها */
import { z } from "zod";
import { courierRates } from "../courier-pay.ts";
import { WORK_RULE_CODES, WORK_RULES, type WorkRule } from "../work-rules.ts";
import { id, idText, text } from "./fields.ts";

const ruleValues = z.object(
  Object.fromEntries(
    WORK_RULE_CODES.map((code) => {
      const { min, max } = WORK_RULES[code];
      return [code, z.number().int().min(min, `أقل قيمة ${min}`).max(max, `أكبر قيمة ${max}`)];
    }),
  ) as Record<WorkRule, z.ZodNumber>,
);
const daysOff = z
  .array(z.number().int().min(0).max(6))
  .max(6, "يوم عمل واحد في الأسبوع على الأقل")
  .transform((days) => [...new Set(days)].sort());

const holidaySchema = z.object({
  id,
  day: z.string(),
  name: z.string(),
  /** عطلة الشركة كلها، أو هذا الفرع وحده */
  forCompany: z.boolean(),
});
export type Holiday = z.infer<typeof holidaySchema>;

export const workRulesQuery = z.object({ branchId: idText.optional() });
export const workRulesSchema = z.object({
  /** ما يعمل به الفرع الآن */
  rules: ruleValues,
  daysOff: z.array(z.number().int()),
  /** ما حُدد لهذا المكان نفسه. الباقي من الشركة، ثم من القيم الأولية */
  own: z.object({
    rules: ruleValues.partial(),
    daysOff: z.array(z.number().int()).nullable(),
    courierRates,
  }),
  /** عمولات الشركة حسب المكان، لمن يفتح أرقام فرع */
  companyRates: courierRates,
  holidays: z.array(holidaySchema),
});
export type WorkRulesView = z.infer<typeof workRulesSchema>;

export const workRulesBody = z.object({
  /** null للشركة كلها */
  branchId: id.nullable(),
  rules: ruleValues.partial(),
  /** null يتبع الشركة */
  daysOff: daysOff.nullable(),
  /** عمولة المندوب حسب المكان. تبقى كما هي إذا لم تُرسل */
  courierRates: courierRates.optional(),
});
export const holidayBody = z.object({
  branchId: id.nullable(),
  day: z.iso.date("اختر اليوم"),
  name: text(80, 2),
});
