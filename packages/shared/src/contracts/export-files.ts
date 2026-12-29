/** الملفات المنزّلة: ما يُجهَّز في الخلفية، والحد اليومي، والموافقة على تجاوزه، وسجل من نزّل ماذا */
import { z } from "zod";
import { SCOPES } from "../access.ts";
import { id, idText, optionalText } from "./fields.ts";

/** القائمة التي فيها بيانات زبائن تُحسب على الموظف كل يوم. مستندات العمل اليومي لا تُحسب */
export const EXPORT_LIMITS = {
  /** ما فوقها يُجهَّز في الخلفية */
  directRows: 5000,
  dayFiles: 20,
  dayRows: 20_000,
  /** أسطر فيها هواتف كاملة، للجميع ومنهم الإدارة العامة */
  dayPhoneRows: 1000,
  preparingFiles: 2,
  keepDays: 7,
  approvalHours: 24,
  /** أطول ملف Excel. ما زاد يُقسم في مجلد مضغوط */
  fileRows: 100_000,
  maxRows: 300_000,
} as const;

export const EXPORT_FORMATS = ["xlsx", "pdf"] as const;
export const EXPORT_STATES = {
  done: "نُزّل",
  preparing: "قيد التجهيز",
  ready: "جاهز",
  failed: "لم يُجهَّز",
  over_limit: "فوق حد اليوم",
  asked: "ينتظر الموافقة",
  refused: "رُفض",
  expired: "انتهت مدته",
} as const;
export type ExportState = keyof typeof EXPORT_STATES;
export const EXPORT_STATE_CODES = Object.keys(EXPORT_STATES) as [ExportState, ...ExportState[]];

export const exportFileSchema = z.object({
  id,
  title: z.string(),
  filters: z.string(),
  format: z.enum(EXPORT_FORMATS),
  state: z.enum(EXPORT_STATE_CODES),
  /** null حتى يُقرأ الملف */
  rows: z.number().int().nullable(),
  hasPhones: z.boolean(),
  /** لماذا يحتاج الهواتف كاملة، أو سبب الرفض أو الفشل */
  reason: z.string().nullable(),
  answer: z.string().nullable(),
  /** من يوافق إذا تجاوز الحد */
  approver: z.enum(SCOPES),
  createdAt: z.string(),
  expiresAt: z.string().nullable(),
});
export type ExportFile = z.infer<typeof exportFileSchema>;
export const exportFileListSchema = z.object({
  items: z.array(exportFileSchema),
  nextCursor: z.number().int().nullable(),
});
export const exportFileListQuery = z.object({ cursor: idText.optional() });

/** ملف واحد باسم صاحبه: طلب ينتظر الموافقة، أو سطر في سجل التنزيلات */
export const exportRecordSchema = exportFileSchema.extend({
  userName: z.string(),
  roleLabel: z.string(),
  place: z.string(),
  /** ما نزّله اليوم من قوائم الزبائن قبل هذا الملف */
  usedRows: z.number().int().nullable(),
});
export type ExportRecord = z.infer<typeof exportRecordSchema>;
export const exportRecordListSchema = z.object({
  items: z.array(exportRecordSchema),
  nextCursor: z.number().int().nullable(),
});
export const downloadLogQuery = z.object({
  branchId: idText.optional(),
  userId: z.uuid().optional(),
  /** ما يستحق النظر: هواتف كاملة، أو أكثر من حد اليوم */
  notable: z.stringbool().optional(),
  cursor: idText.optional(),
});
export const exportRefuseBody = z.object({ note: optionalText(400) });

/** جواب التنزيل إذا لم يخرج الملف فوراً */
export const exportQueuedSchema = z.object({
  fileId: id,
  state: z.enum(["preparing", "over_limit"]),
});
export type ExportQueued = z.infer<typeof exportQueuedSchema>;
