/** نقل فرع من النظام القديم: الدفعة وملفاتها، وليلة النقل، وموافقة الإدارة */
import { z } from "zod";
import { OFFICE_NUMBERS, type OfficeNumber } from "../opening.ts";
import { OPENING_FILE_KINDS } from "../opening-files.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";

export const OPENING_STATUS_LABELS = {
  draft: "تحت الإعداد",
  signed: "وقّعها المدير",
  approved: "انتقل",
  cancelled: "أُلغي",
} as const;
export type OpeningStatus = keyof typeof OPENING_STATUS_LABELS;
export const OPENING_STATUSES = Object.keys(OPENING_STATUS_LABELS) as [
  OpeningStatus,
  ...OpeningStatus[],
];

export const OPENING_CALL_LABELS = {
  confirmed: "أكّد الرصيد",
  denied: "قال إنه غير صحيح",
  no_answer: "لم يرد",
  no_phone: "الرقم لا يعمل",
} as const;
export type OpeningCallResult = keyof typeof OPENING_CALL_LABELS;
export const OPENING_CALL_RESULTS = Object.keys(OPENING_CALL_LABELS) as [
  OpeningCallResult,
  ...OpeningCallResult[],
];

/** ما ظهر عند مسح القطعة أمام الملفات */
export const OPENING_SCAN_RESULTS = ["in_file", "delivered", "unknown"] as const;
export type OpeningScanResult = (typeof OPENING_SCAN_RESULTS)[number];
export const OPENING_SCAN_LABELS: Record<OpeningScanResult, string> = {
  in_file: "في الملف",
  delivered: "الملف يقول إنها سُلّمت. ضعها في رف المعزول",
  unknown: "ليست في الملف. ضعها في رف المعزول",
};

export const openingStartBody = z.object({ branchId: id });
export const openingFileParams = z.object({ id: idText, kind: z.enum(OPENING_FILE_KINDS) });
export const openingFileQuery = z.object({ name: text(200) });
export const openingKindParams = openingFileParams.pick({ kind: true });
export const openingRowsQuery = z.object({
  kind: z.enum(OPENING_FILE_KINDS),
  /** المرفوضة، أو الغائبة عن المسح، أو ما أجرتها غير سعر التاجر الجديد */
  only: z.enum(["refused", "missing", "repriced"]).optional(),
  after: z.coerce.number().int().min(0).default(0),
});

export const openingScanBody = z.object({
  code: text(60),
  branchId: id,
  /** بقيت معه. null إذا دخلت المخزن */
  courierId: z.uuid().nullable(),
});
export const openingCountBody = z.object({ counted: amount });
export const openingPersonParams = z.object({ id: idText, userId: z.uuid() });
export const openingBookedBody = z.object({
  booked: amount,
  /** لمندوب لم يُقفل: عمولته التي لم تُدفع */
  commission: amount.default(0),
  isCourier: z.boolean().default(false),
});
export const openingFiguresBody = z.object({
  merchants: z.number().int(),
  held: z.number().int(),
  hasOwnRecords: z.boolean(),
});
const OFFICE_CODES = Object.keys(OFFICE_NUMBERS) as [OfficeNumber, ...OfficeNumber[]];
export const openingGapBody = z.object({
  code: z.enum(OFFICE_CODES),
  reason: text(400, 5),
  document: text(120),
});
export type OpeningGapReasons = Partial<
  Record<OfficeNumber, { reason: string; document: string; byName: string }>
>;
export const openingDebtBody = z.object({
  userId: z.uuid(),
  amount: amount.min(1, "اكتب المبلغ"),
  instalment: amount.min(1, "اكتب القسط"),
  reason: text(200),
  paper: text(60),
});
export const openingDebtParams = z.object({ id: idText, debtId: idText });
export const openingCallParams = z.object({ id: idText, merchantId: idText });
export const openingCallBody = z.object({
  result: z.enum(OPENING_CALL_RESULTS),
  note: optionalText(400),
});
/** سبب الإلغاء، أو قرار أن يكمل النقل */
export const openingReasonBody = z.object({ reason: text(400, 5) });
export const openingSignBody = z.object({
  /** نقد خرج إلى تاجر أو فرع ولم يصل يوقف النقل */
  nothingOnTheWay: z.literal(true, "أكّد أن لا نقد في الطريق"),
});

/** ما يجب أن يصح قبل زر الموافقة: كعمل مطلوب ما دام باقياً، ثم كما صار بعد أن تم */
export const OPENING_CHECKS = {
  files: { todo: "رفع الملفات وتصحيح أسطرها", done: "كل سطر في الملفات صحيح" },
  merchants: { todo: "فتح حسابات التجار الذين في الملف", done: "كل تاجر في الملف له حساب" },
  scanned: { todo: "قرار الإدارة في ما لم يُمسح", done: "كل شحنة مُسحت، أو لها قضية فقدان" },
  counted: {
    todo: "عدّ كل صندوق أمام شاهد، وكتابة رقم الدفتر القديم",
    done: "كل صندوق عُدّ أمام شاهد، ومعه رقم الدفتر القديم",
  },
  figures: {
    todo: "إدخال أرقام الإدارة، وسبب كل فرق ووثيقته",
    done: "أرقام الإدارة مطابقة، أو لكل فرق سبب ووثيقة",
  },
  calls: { todo: "تسجيل اتصال الإدارة بالتجار", done: "اتصالات الإدارة بالتجار مسجلة" },
  signed: { todo: "توقيع مدير الفرع", done: "وقّعها مدير الفرع" },
} as const;
export type OpeningCheckCode = keyof typeof OPENING_CHECKS;
const CHECK_CODES = Object.keys(OPENING_CHECKS) as [OpeningCheckCode, ...OpeningCheckCode[]];

const count = z.number().int();
export const openingMerchantsSchema = z.object({
  created: count,
  refused: z.array(z.object({ line: count, message: z.string() })),
  /** أسطر لم يصلها بعد: يكمل بضغطة ثانية من حيث وقف */
  left: count,
});
export type OpeningMerchants = z.infer<typeof openingMerchantsSchema>;

export const openingSummarySchema = z.object({
  id,
  branchId: id,
  branchName: z.string(),
  status: z.enum(OPENING_STATUSES),
  createdAt: z.string(),
  approvedAt: z.string().nullable(),
});
export type OpeningSummary = z.infer<typeof openingSummarySchema>;

export const openingSchema = openingSummarySchema.extend({
  /** دفعة قبلها حُذفت بعد أن دخلت أرقام الإدارة. للإدارة وحدها */
  removedBefore: z.object({ at: z.string(), byName: z.string() }).nullable(),
  files: z.array(
    z.object({
      kind: z.enum(OPENING_FILE_KINDS),
      name: z.string(),
      uploadedByName: z.string(),
      uploadedAt: z.string(),
      rows: count,
      refused: count,
    }),
  ),
  /** تجار في الملف لم يُنشأ حسابهم */
  newMerchants: count,
  scans: z.object({ inFile: count, scanned: count, missing: count, isolated: count }),
  counts: z.array(
    z.object({
      userId: z.uuid(),
      userName: z.string(),
      isCourier: z.boolean(),
      /** null إذا لم يُعدّ بعد، أو لا يحق للقارئ أن يراه الآن */
      counted: amount.nullable(),
      booked: amount.nullable(),
      commission: amount,
      /** كتب صاحبه عدّه، ولو لم يحق للقارئ أن يراه: ينتظر شاهداً أو عليه شاهد */
      isWritten: z.boolean(),
      isCounted: z.boolean(),
      isBooked: z.boolean(),
      witnessName: z.string().nullable(),
    }),
  ),
  debts: z.array(
    z.object({
      id,
      userName: z.string(),
      amount,
      instalment: amount,
      reason: z.string(),
      paper: z.string(),
    }),
  ),
  /** null لمن لا يراها: الفرع دائماً، ومن سيُدخلها قبل أن يُدخلها */
  figures: z
    .object({
      hasOwnRecords: z.boolean(),
      gaps: z.array(
        z.object({
          code: z.enum(OFFICE_CODES),
          batch: count,
          office: count,
          reason: z.string().nullable(),
          document: z.string().nullable(),
        }),
      ),
      merchants: count,
      held: count,
      byName: z.string(),
    })
    .nullable(),
  /** للإدارة بعد أن تُدخل أرقامها، لأن فيها أرصدة التجار */
  calls: z.array(
    z.object({
      merchantId: id,
      name: z.string(),
      amount: count,
      /** من أكبر الأرصدة. وإلا فمن اختيار النظام عشوائياً */
      isLargest: z.boolean(),
      result: z.enum(OPENING_CALL_RESULTS).nullable(),
      note: z.string().nullable(),
      calledByName: z.string().nullable(),
    }),
  ),
  missingDecision: z.string().nullable(),
  signedByName: z.string().nullable(),
  approvedByName: z.string().nullable(),
  cancelReason: z.string().nullable(),
  checks: z.array(
    z.object({ code: z.enum(CHECK_CODES), isOk: z.boolean(), detail: z.string().nullable() }),
  ),
});
export type Opening = z.infer<typeof openingSchema>;

/** من يعمل في الفرع: لاختيار من بقيت معه القطع، وصاحب الصندوق أو الدين */
export const openingPersonSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  isCourier: z.boolean(),
});
export type OpeningPerson = z.infer<typeof openingPersonSchema>;

export const openingRowSchema = z.object({
  line: count,
  cells: z.array(z.string()),
  problem: z.string().nullable(),
  number: z.string().nullable(),
  price: amount.nullable(),
  /** للتاجر والموظف: أُنشئ حسابه */
  hasAccount: z.boolean().nullable(),
});
export type OpeningRowShown = z.infer<typeof openingRowSchema>;

export const openingScanSchema = z.object({
  result: z.enum(OPENING_SCAN_RESULTS),
  /** مُسحت قبلها. تُحسب مرة واحدة */
  isAgain: z.boolean(),
  /** رقمها عندنا، ليُطبع ملصقها */
  number: z.string().nullable(),
  recipientName: z.string().nullable(),
  message: z.string(),
});
export type OpeningScan = z.infer<typeof openingScanSchema>;
