/** ملف شحنات يرفعه التاجر أو موظفنا عنه: ما قرأناه، وما رُفض وسببه، وما أُنشئ */
import { z } from "zod";
import { UPLOAD_FIELD_CODES, UPLOAD_LIMITS } from "../shipment-upload.ts";
import { governorate, id, idText, text } from "./fields.ts";

/** يصل الملف نفسه في جسم الطلب، وهذه معه */
export const uploadSentQuery = z.object({
  name: text(120),
  /** غيابه لتاجر بلا متاجر، أو بمتجر واحد */
  store: idText.optional(),
});
/** موظفنا يرفعه عن تاجر */
export const staffUploadSentQuery = uploadSentQuery.extend({
  merchantId: idText,
  /** فرع المنشأ الظاهر للموظف حين اختار الملف */
  expectedOriginBranchId: idText.optional(),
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

/** يُعاد حتى لا يبقى شيء. انقطاعه في الوسط لا ينشئ شحنة مرتين */
export const uploadCreateBody = z.object({
  /**
   * ينشئ المشكوك فيها التي عُرضت عليه. تُرسل في أول طلب وحده، فما نجده مكرراً أثناء
   * الإنشاء لم يره بعد
   */
  withDoubtful: z.boolean(),
});
const reviewVersion = z.string().regex(/^[0-9a-f]{64}$/);
const staffReview = {
  expectedUserId: z.uuid().optional(),
  expectedReviewVersion: reviewVersion.optional(),
};
export const staffUploadCreateBody = uploadCreateBody.extend(staffReview);
export const staffUploadColumnsBody = uploadColumnsBody.extend(staffReview);
export const uploadProgressSchema = z.object({
  created: z.number().int(),
  left: z.number().int(),
});
export type UploadProgress = z.infer<typeof uploadProgressSchema>;

export const UPLOAD_LINE_STATES = {
  refused: "مرفوضة",
  doubtful: "تشبه غيرها",
  ready: "جاهزة",
  created: "أُنشئت",
} as const;
export type UploadLineState = keyof typeof UPLOAD_LINE_STATES;
export const UPLOAD_LINE_STATE_CODES = Object.keys(UPLOAD_LINE_STATES) as [
  UploadLineState,
  ...UploadLineState[],
];

const issueField = z.enum([...UPLOAD_FIELD_CODES, "other"]);
export type UploadIssue = z.infer<typeof issueField>;
export const uploadLinesQuery = z.object({
  /** رقم السطر في الملف الأصلي، بما فيه سطر العناوين */
  line: idText.optional(),
  issue: issueField.optional(),
  corrected: z.stringbool().optional(),
  state: z.enum(UPLOAD_LINE_STATE_CODES).optional(),
  /** آخر سطر وصل */
  cursor: idText.optional(),
});
const uploadValues = z.partialRecord(
  z.enum(UPLOAD_FIELD_CODES),
  z.string().trim().max(UPLOAD_LIMITS.cell),
);
/** السطر كما يُقرأ الآن: ما في الملف، وفوقه ما صُحح على الشاشة */
export const uploadLineSchema = z.object({
  lineVersion: reviewVersion,
  line: z.number().int(),
  state: z.enum(UPLOAD_LINE_STATE_CODES),
  /** سبب الرفض أو الشك */
  text: z.string().nullable(),
  number: z.string().nullable(),
  values: uploadValues,
  /** حقول كُتبت على الشاشة */
  fixed: z.array(z.enum(UPLOAD_FIELD_CODES)),
  /** عرفنا منطقتها وفرعها. غيرها تُقبل وتنتظر من يحددها */
  isAreaKnown: z.boolean(),
});
export type UploadLine = z.infer<typeof uploadLineSchema>;
export const uploadLinesSchema = z.object({
  items: z.array(uploadLineSchema),
  nextCursor: id.nullable(),
});
export type UploadLines = z.infer<typeof uploadLinesSchema>;
export const memberUploadLinesSchema = uploadLinesSchema.extend({
  items: z.array(uploadLineSchema.omit({ lineVersion: true })),
});
export type MemberUploadLines = z.infer<typeof memberUploadLinesSchema>;

/** تصحيح سطر في مكانه. ما لم يُرسل يبقى كما هو */
export const uploadLineBody = z.object({ values: uploadValues });
export const staffUploadLineBody = uploadLineBody.extend({
  expectedUserId: z.uuid().optional(),
  expectedLineVersion: reviewVersion.optional(),
});
export const uploadLineParam = z.object({ id: idText, line: idText });

/** سجل ملفات الفرع. أسطر الملف تُحذف بعد أيام، ويبقى من رفعه ومتى وكم أُنشئ منه */
export const uploadLogQuery = z.object({
  branchId: idText.optional(),
  merchantId: idText.optional(),
  cursor: idText.optional(),
});
export const uploadLogRowSchema = uploadSummarySchema.extend({
  merchantId: id,
  merchantName: z.string(),
  branchName: z.string(),
  /** رفعه التاجر أو موظفه من تطبيقه */
  isByMerchant: z.boolean(),
  /** رفعه موظف في الفرع وأسطره لم تُحذف بعد. وما رفعه التاجر له وحده */
  mayOpen: z.boolean(),
});
export type UploadLogRow = z.infer<typeof uploadLogRowSchema>;
export const uploadLogSchema = z.object({
  items: z.array(uploadLogRowSchema),
  nextCursor: id.nullable(),
});
export type UploadLog = z.infer<typeof uploadLogSchema>;
export const staffUploadSchema = uploadSchema.extend({
  reviewVersion,
  merchantId: id,
  merchantName: z.string(),
  /** جميع الأسطر المرفوضة، حتى ما بعد أول مئة سطر */
  issues: z.array(z.object({ field: issueField, count: z.number().int() })),
});
export type StaffUpload = z.infer<typeof staffUploadSchema>;
