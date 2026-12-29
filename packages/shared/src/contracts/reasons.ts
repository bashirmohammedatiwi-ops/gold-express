/** أسباب عدم التسليم والتأجيل وتفصيلها، كما تكتبها الإدارة ويختار منها المندوب والموظف */
import { z } from "zod";
import { REASON_ACTION_CODES, REASON_KIND_CODES, REASON_LIMITS } from "../reasons.ts";
import { FAILURE_REASON_CODES } from "../shipment.ts";
import { id, text } from "./fields.ts";

export const reasonSchema = z.object({
  id,
  kind: z.enum(REASON_KIND_CODES),
  /** السبب الذي هذا تفصيله. null لسبب رئيسي */
  parentId: id.nullable(),
  /** كيف نعامله. null للتأجيل */
  code: z.enum(FAILURE_REASON_CODES).nullable(),
  label: z.string(),
  isActive: z.boolean(),
  /** من أسباب النظام: يُسمّى ويُخفى، ولا يتغير معناه */
  isBuiltIn: z.boolean(),
  action: z.enum(REASON_ACTION_CODES),
  /** ساعات دوام قبل العمل التلقائي */
  waitHours: z.number().int(),
  /** كم مرة تُعاد المحاولة، ثم يتصل موظف المتابعة */
  times: z.number().int(),
});
export type Reason = z.infer<typeof reasonSchema>;

const label = text(REASON_LIMITS.label);
const changeable = {
  label,
  isActive: z.boolean(),
  action: z.enum(REASON_ACTION_CODES),
  waitHours: z.number().int().min(0).max(REASON_LIMITS.waitHours),
  times: z.number().int().min(1).max(REASON_LIMITS.times),
};
/** سبب جديد، أو تفصيل تحت سبب. التفصيل يأخذ معنى سببه وما يحدث بعده */
export const reasonAddBody = z.discriminatedUnion("under", [
  z.object({ under: z.literal("reason"), parentId: id, label }),
  z.object({ under: z.literal("postpone"), label }),
  z.object({ under: z.literal("failure"), label, code: z.enum(FAILURE_REASON_CODES) }),
]);
export const reasonChangeBody = z.object(changeable);

/** ما يختار منه المندوب في هاتفه. يُحفظ فيه، فيعمل بلا إنترنت */
export const courierReasonSchema = reasonSchema.pick({
  id: true,
  kind: true,
  parentId: true,
  code: true,
  label: true,
});
export type CourierReason = z.infer<typeof courierReasonSchema>;
export const courierReasonsSchema = z.array(courierReasonSchema);

/** عمل ينتظر وقته على هذه الشحنة */
export const automaticStepSchema = z.object({
  action: z.enum(REASON_ACTION_CODES),
  dueAt: z.string(),
});
export type AutomaticStep = z.infer<typeof automaticStepSchema>;
