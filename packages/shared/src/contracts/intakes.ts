/** رابط الاستقبال: نظام يرسل طلباته كما هي، وصاحب الحساب يطابق حقولها مرة */
import { z } from "zod";
import { INTAKE_LIMITS, NEEDED_PATHS } from "../intake.ts";
import { UPLOAD_FIELD_CODES } from "../shipment-upload.ts";
import { instant } from "./fields.ts";

const field = z.enum(UPLOAD_FIELD_CODES);
/** أين حقلنا في طلباته */
export const intakePlaceSchema = z.object({
  field,
  path: z.string().min(1).max(INTAKE_LIMITS.path),
});
const orderFields = z.array(intakePlaceSchema);

export const intakeFieldsBody = z.object({
  fields: orderFields
    .refine(
      (chosen) => new Set(chosen.map(({ field }) => field)).size === chosen.length,
      "لكل حقل مكان واحد",
    )
    .refine(
      (chosen) => NEEDED_PATHS.every((needed) => chosen.some(({ field }) => field === needed)),
      "اختر مكان الهاتف والعنوان والمبلغ ورقم الطلب",
    ),
  /** كتب 45 وقصد 45,000 */
  inThousands: z.boolean(),
});

/** طلب وصل ويحتاج عين صاحبه. يُحذف بعد أيام */
export const intakeProblemSchema = z.object({
  id: z.number().int(),
  at: instant,
  reference: z.string().nullable(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  text: z.string(),
});

export const intakePathSchema = z.object({ path: z.string(), sample: z.string() });

export const intakeSchema = z.object({
  /** آخر طلب وصل. null قبل الأول */
  lastAt: instant.nullable(),
  /** ما في طلباته، ومثال من آخرها */
  paths: z.array(intakePathSchema),
  /** isSaved خطأ: ما خمّناه من الأسماء، وينتظر أن يؤكده */
  fields: orderFields,
  isSaved: z.boolean(),
  /** لا تُحفظ المطابقة بغيرها */
  needed: z.array(field),
  inThousands: z.boolean(),
  /** كل المبالغ أقل من ألف، فنسأله هل يكتبها بالألف */
  asksThousands: z.boolean(),
  created: z.number().int(),
  /** وصلت قبل أن يطابق الحقول */
  waiting: z.number().int(),
  refused: z.number().int(),
  /** لم تُنشأ. أحدثها */
  problems: z.array(intakeProblemSchema),
  /** أُعيدت بعد إنشائها بمبلغ آخر، والشحنة باقية بالأول */
  changed: z.array(intakeProblemSchema),
});
export type Intake = z.infer<typeof intakeSchema>;

/** الرابط كاملاً. يظهر في هذا الجواب وحده، ولا نحفظ إلا بصمته */
export const intakeLinkSchema = z.object({ url: z.string() });

/** جوابنا للنظام المرسل. 200 ولو لم تُنشأ، فلا يعيد الإرسال بلا نهاية أو يوقف الربط */
export const intakeAnswerSchema = z.object({
  orders: z.array(
    z.object({ status: z.enum(["created", "waiting"]), number: z.string().nullable() }),
  ),
});
