/** ملف شحنات يرفعه التاجر: ما قرأناه، وما رُفض وسببه، وما أُنشئ */
import { z } from "zod";
import { UPLOAD_FIELD_CODES, UPLOAD_LIMITS } from "../shipment-upload.ts";
import { governorate, id, idParam, idText, text, writtenText } from "./fields.ts";

/** يصل الملف نفسه في جسم الطلب، وهذه معه */
export const uploadSentQuery = z.object({
  name: text(120),
  /** غيابه لتاجر بلا متاجر، أو بمتجر واحد */
  store: idText.optional(),
});

const columns = z
  .array(
    z.object({
      field: z.enum(UPLOAD_FIELD_CODES),
      column: z
        .number()
        .int()
        .min(0)
        .max(UPLOAD_LIMITS.columns - 1),
    }),
  )
  .max(UPLOAD_FIELD_CODES.length);
export const uploadColumnsBody = z.object({
  columns: columns.refine(
    (chosen) => new Set(chosen.map(({ field }) => field)).size === chosen.length,
    "لكل حقل عمود واحد",
  ),
  /** كتب 45 وقصد 45,000 */
  inThousands: z.boolean(),
});

export const uploadSummarySchema = z.object({
  id,
  name: z.string(),
  storeId: id.nullable(),
  storeName: z.string().nullable(),
  byName: z.string(),
  createdAt: z.string(),
  rows: z.number().int(),
  /** صحيحة ولم تُنشأ بعد */
  ready: z.number().int(),
  /** صحيحة، لكنها تشبه شحنة أُنشئت أو سطراً قبلها */
  doubtful: z.number().int(),
  refused: z.number().int(),
  created: z.number().int(),
});
export type UploadSummary = z.infer<typeof uploadSummarySchema>;

const row = {
  line: z.number().int(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
};
export const uploadRowSchema = z.object({
  ...row,
  /** سبب الرفض أو الشك */
  text: z.string(),
  /** ما كُتب تحت كل عمود عرفناه، ومنه يصحح السطر */
  values: z.array(z.object({ field: z.enum(UPLOAD_FIELD_CODES), text: z.string() })),
});
/** كما فهمناه، فيقارنه بملفه قبل أن يضيفه */
export const uploadReadyRowSchema = z.object({
  ...row,
  governorate,
  /** كما كتبها إذا لم نعرفها */
  areaName: z.string().nullable(),
  amount: z.number().int(),
});

export const uploadSchema = uploadSummarySchema.extend({
  headers: z.array(z.string()),
  columns,
  /** لازمة ولم نجدها، فلا يُقرأ سطر قبل اختيارها */
  missing: z.array(z.enum(UPLOAD_FIELD_CODES)),
  inThousands: z.boolean(),
  /** كل المبالغ أقل من ألف، فنسأله هل كتبها بالألف */
  asksThousands: z.boolean(),
  /** من الجاهزة: منطقتها غير معروفة، ونحددها نحن */
  withoutArea: z.number().int(),
  /** مجموع مبالغ الجاهزة، يقارنه بمجموع ملفه */
  readyAmount: z.number().int(),
  readyRows: z.array(uploadReadyRowSchema),
  /** أولها. والباقي في الملف الذي ينزل */
  refusedRows: z.array(uploadRowSchema),
  doubtfulRows: z.array(uploadRowSchema),
});
export type Upload = z.infer<typeof uploadSchema>;

export const uploadRowParam = idParam.extend({ line: idText });
/** سطر صححه في الشاشة. ما لا عمود له في ملفه لا يُكتب */
export const uploadRowBody = z
  .object({
    values: z
      .array(
        z
          .object({
            field: z.enum(UPLOAD_FIELD_CODES),
            text: writtenText().max(UPLOAD_LIMITS.cell),
          })
          .strict(),
      )
      .min(1)
      .max(UPLOAD_FIELD_CODES.length),
  })
  .strict();

/** يُعاد حتى لا يبقى شيء. انقطاعه في الوسط لا ينشئ شحنة مرتين */
export const uploadCreateBody = z.object({
  /**
   * ينشئ المشكوك فيها التي عُرضت عليه. تُرسل في أول طلب وحده، فما نجده مكرراً أثناء
   * الإنشاء لم يره بعد
   */
  withDoubtful: z.boolean(),
});
export const uploadProgressSchema = z.object({
  created: z.number().int(),
  left: z.number().int(),
});
export type UploadProgress = z.infer<typeof uploadProgressSchema>;
