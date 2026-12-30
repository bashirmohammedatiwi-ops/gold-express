/** مطابقة شركة التوصيل: رفع كشفها، ونتيجته، ومتابعة كل فرق */
import { z } from "zod";
import { STATEMENT_FIELD_CODES, STATEMENT_LIMITS } from "../carrier-statement.ts";
import {
  OUR_STEPS,
  RECONCILE_COVERS_CODES,
  RECONCILE_FIELD_CODES,
  RECONCILE_OUTCOME_CODES,
  RECONCILE_REASON_CODES,
  RECONCILE_SOURCE_CODES,
  RECONCILE_STEP_CODES,
  SIDE_STATE_CODES,
  type SideState,
} from "../reconciliation.ts";
import { daysBetween } from "../work-days.ts";
import { amount, dayText, id, idText, instant, optionalText, searchText, text } from "./fields.ts";

const count = z.number().int();
const sum = z.number().int();

const days = { from: dayText, to: dayText };
const inOrder = ({ from, to }: { from: string; to: string }, ctx: z.RefinementCtx): void => {
  if (from > to) {
    ctx.addIssue({ code: "custom", message: "آخر يوم قبل أول يوم", path: ["to"] });
  } else if (daysBetween(from, to) >= STATEMENT_LIMITS.days) {
    const message = `أطول فترة ${STATEMENT_LIMITS.days} يوماً`;
    ctx.addIssue({ code: "custom", message, path: ["from"] });
  }
};

const asked = {
  ...days,
  covers: z.enum(RECONCILE_COVERS_CODES).default("ended"),
  /** يولده من يضغط، فلا يُسجل الضغط مرتين مطابقتين */
  requestId: z.uuid(),
};
export const reconcileSystemBody = z.object(asked).superRefine(inOrder);

/** كشفنا نحن لهذه الأيام: يُنزّل ويُرسل إلى الشركة */
export const ourStatementQuery = z.object({ ...days, covers: asked.covers });
export interface OurStatementRow {
  number: string;
  theirNumber: string | null;
  state: SideState;
  cash: number;
  fee: number;
  day: string | null;
}

/** {"number":0,"cash":3}: أي عمود لأي حقل، لمن اختارها بيده */
const pickedColumns = z
  .string()
  .max(300)
  .transform((json, ctx) => {
    try {
      const column = z.number().int().min(0).max(59);
      return z.partialRecord(z.enum(STATEMENT_FIELD_CODES), column).parse(JSON.parse(json));
    } catch {
      ctx.addIssue({ code: "custom", message: "اختيار الأعمدة غير صحيح" });
      return z.NEVER;
    }
  });
/** الملف نفسه هو جسم الطلب، والبقية في الرابط */
export const reconcileFileQuery = z
  .object({ ...asked, name: text(200), columns: pickedColumns.optional() })
  .superRefine(inOrder);

/** id: طُوبق. وإلا لم نعرف أعمدته، فيختارها من رفعه ويرسله ثانية */
export const reconcileReceivedSchema = z.object({
  id: id.nullable(),
  headers: z.array(z.string()),
  columns: z.partialRecord(z.enum(STATEMENT_FIELD_CODES), z.number().int()),
});
export type ReconcileReceived = z.infer<typeof reconcileReceivedSchema>;

const totals = z.object({ cash: sum, fee: sum });
export const reconciliationSchema = z.object({
  id,
  carrierId: id,
  carrierName: z.string(),
  from: z.string(),
  to: z.string(),
  covers: z.enum(RECONCILE_COVERS_CODES),
  source: z.enum(RECONCILE_SOURCE_CODES),
  fileName: z.string().nullable(),
  byName: z.string(),
  /** رفعته الشركة من بوابتها */
  isTheirs: z.boolean(),
  at: instant,
  comparedAt: instant,
  matched: count,
  different: count,
  missingHere: count,
  missingThere: count,
  /** فروق لم يُعرف فيها الصحيح بعد */
  waiting: count,
  ours: totals,
  theirs: totals,
});
export type Reconciliation = z.infer<typeof reconciliationSchema>;
export const reconciliationsQuery = z.object({ cursor: idText.optional() });
export const reconciliationsSchema = z.object({
  items: z.array(reconciliationSchema),
  nextCursor: count.nullable(),
});

export const reconciliationFileSchema = reconciliationSchema.extend({
  /** أكثر الأسباب تكراراً أولاً */
  reasons: z.array(z.object({ reason: z.enum(RECONCILE_REASON_CODES), rows: count })),
  can: z.object({ follow: z.boolean() }),
});
export type ReconciliationFile = z.infer<typeof reconciliationFileSchema>;

/** differences كل ما ليس متطابقاً، وwaiting ما لم يُعرف صحيحه منها */
export const RECONCILE_VIEWS = {
  waiting: "تنتظر المتابعة",
  different: "مختلفة",
  missing_here: "ليست عندنا",
  missing_there: "ليست عندها",
  matched: "متطابقة",
  all: "الكل",
} as const;
export type ReconcileView = keyof typeof RECONCILE_VIEWS;
export const reconcileRowsQuery = z.object({
  view: z
    .enum(["waiting", "different", "missing_here", "missing_there", "matched", "all"])
    .default("waiting"),
  reason: z.enum(RECONCILE_REASON_CODES).optional(),
  search: searchText,
  cursor: idText.optional(),
});

export const reconcileRowSchema = z.object({
  id,
  number: z.string(),
  theirNumber: z.string().nullable(),
  /** سطرها في الملف. null لما عندنا وحدنا */
  line: count.nullable(),
  /** شحنة نعرفها، ولو لم نسلّمها لهذه الشركة */
  isOurs: z.boolean(),
  outcome: z.enum(RECONCILE_OUTCOME_CODES),
  differs: z.array(z.enum(RECONCILE_FIELD_CODES)),
  reasons: z.array(z.enum(RECONCILE_REASON_CODES)),
  ours: z
    .object({
      state: z.enum(SIDE_STATE_CODES),
      cash: sum,
      fee: sum,
      day: z.string().nullable(),
    })
    .nullable(),
  theirs: z
    .object({
      /** بكلمتها هي */
      state: z.string().nullable(),
      cash: sum.nullable(),
      fee: sum.nullable(),
      day: z.string().nullable(),
    })
    .nullable(),
  step: z.enum(RECONCILE_STEP_CODES),
  note: z.string().nullable(),
  noteByName: z.string().nullable(),
  noteAt: instant.nullable(),
  /** جواب الشركة من بوابتها */
  answer: z.string().nullable(),
  answerByName: z.string().nullable(),
  answerAt: instant.nullable(),
  /** يمكن أن يُوقف مبلغها حتى يُحسم */
  canHold: z.boolean(),
});
export type ReconcileRow = z.infer<typeof reconcileRowSchema>;
export const reconcileRowsSchema = z.object({
  items: z.array(reconcileRowSchema),
  nextCursor: count.nullable(),
});

export const reconcileStepBody = z
  .object({
    /** ما رآه من يضغط. إذا سبقه غيره يراه أولاً */
    was: z.enum(RECONCILE_STEP_CODES),
    step: z.enum(OUR_STEPS),
    note: optionalText(400),
  })
  .refine(({ step, note }) => step !== "theirs" || note !== null, {
    message: "اكتب لماذا الصحيح عندها، وماذا فعلتم",
    path: ["note"],
  });
export const reconcileHoldBody = z.object({ note: optionalText(400) });

/** كشف يرسله نظام الشركة بنفسه. بلغة /v1 */
export const apiCarrierStatementBody = z
  .object({
    /** رقم الكشف، وتولّدونه أنتم: إرساله مرتين كشف واحد */
    id: z.uuid(),
    from: z.iso.date(),
    to: z.iso.date(),
    covers: z.enum(RECONCILE_COVERS_CODES).default("ended"),
    items: z
      .array(
        z.object({
          number: text(60),
          your_number: optionalText(60).default(null),
          status: text(120).nullable().default(null),
          amount: amount.nullable().default(null),
          fee: amount.nullable().default(null),
          date: z.iso.date().nullable().default(null),
        }),
      )
      .min(1)
      .max(STATEMENT_LIMITS.rows),
  })
  .superRefine(inOrder);
export const apiCarrierStatementSchema = z.object({
  id,
  matched: count,
  different: count,
  missing_here: count,
  missing_there: count,
  /** ما لم يتطابق: رقمه ولماذا */
  differences: z.array(
    z.object({
      number: z.string(),
      outcome: z.enum(RECONCILE_OUTCOME_CODES).exclude(["matched"]),
      reasons: z.array(z.string()),
    }),
  ),
});
export type ApiCarrierStatement = z.infer<typeof apiCarrierStatementSchema>;
