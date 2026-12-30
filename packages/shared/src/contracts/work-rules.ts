/** أرقام عمل الفروع وعطلها */
import { z } from "zod";
import { courierRates } from "../courier-pay.ts";
import { ruleValue } from "../work-rule-words.ts";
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

const ruleChange = z.object({
  at: z.string(),
  by: z.string().nullable(),
  /** غُيّر في الشركة كلها، أو في هذا الفرع وحده */
  forCompany: z.boolean(),
  /** القيمة قبله مكتوبة. null إذا لم يكن لهذا المكان رقم خاص به */
  before: z.string().nullable(),
});
export type RuleChange = z.infer<typeof ruleChange>;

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
  /** ما يسري إذا لم يُحدد شيء هنا: رقم الشركة للفرع، والأولي للشركة */
  defaults: ruleValues,
  /** عمولات الشركة حسب المكان، لمن يفتح أرقام فرع */
  companyRates: courierRates,
  /** آخر من غيّر الرقم الذي يسري هنا، من سجل التغييرات */
  changes: z.partialRecord(z.enum(WORK_RULE_CODES), ruleChange),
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
/** رقم واحد. was: ما كان محدداً هنا حين فتح الموظف الشاشة، فلا يمحو تغيير غيره وهو لا يدري */
export const workRuleBody = z
  .object({
    branchId: id.nullable(),
    code: z.enum(WORK_RULE_CODES),
    /** null يعيده: إلى رقم الشركة للفرع، وإلى الأولي للشركة */
    value: z.number("اكتب الرقم").int("اكتب رقماً بلا كسور").nullable(),
    was: z.number().int().nullable(),
  })
  .superRefine(({ code, value }, ctx) => {
    const { min, max } = WORK_RULES[code];
    if (value === null || (value >= min && value <= max)) return;
    const message =
      value < min ? `أقل قيمة ${ruleValue(code, min)}` : `أكبر قيمة ${ruleValue(code, max)}`;
    ctx.addIssue({ code: "custom", path: ["value"], message });
  });
export const weekendBody = z.object({ branchId: id.nullable(), daysOff: daysOff.nullable() });
export const courierRatesBody = z.object({ branchId: id.nullable(), courierRates });
export const holidayBody = z.object({
  branchId: id.nullable(),
  day: z.iso.date("اختر اليوم"),
  name: text(80, 2),
});
