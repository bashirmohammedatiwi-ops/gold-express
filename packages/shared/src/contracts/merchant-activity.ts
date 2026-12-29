/** ملف التاجر: كم يرسل كل أسبوع، وما يرجع عليه ولماذا، وما ربحناه منه، وهل يخف */
import { z } from "zod";
import { profitParts } from "./money-reports.ts";

const count = z.number().int();

export const merchantActivitySchema = z.object({
  /** الأيام التي تُحسب فيها كل الأرقام */
  from: z.string(),
  to: z.string(),
  /** الأقدم أولاً. كل واحد سبعة أيام، بيوم إضافة الشحنة */
  weeks: z.array(z.object({ from: z.string(), to: z.string(), sent: count, returned: count })),
  /** ما تقرر رجوعه مما أرسله، وصل إليه أو ما زال في طريقه */
  returns: z.object({
    sent: count,
    returned: count,
    /** السبب ومعه كل تفصيله. id فارغ لما رجع بلا سبب مسجل */
    reasons: z.array(z.object({ id: count.nullable(), label: z.string(), count })),
  }),
  fading: z
    .discriminatedUnion("kind", [
      z.object({ kind: z.literal("silent"), usual: count, days: count }),
      z.object({ kind: z.literal("fewer"), usual: count, last: count }),
    ])
    .nullable(),
  /** null لمن لا يرى حسابات الشركة. ومن له فرع يرى ربح فرعه وحده */
  profit: profitParts.extend({ delivered: count }).nullable(),
});
export type MerchantActivity = z.infer<typeof merchantActivitySchema>;
