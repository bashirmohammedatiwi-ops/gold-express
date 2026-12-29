/** عمل واحد على كل ما حدده الموظف. المعاينة هي التنفيذ نفسه بلا حفظ، فما تقوله هو ما يحدث */
import { z } from "zod";
import type { Permission } from "../access.ts";
import { parcelChoiceSchema } from "./error.ts";
import { optionalText, text } from "./fields.ts";

/** أكثر ما يُنفذ مرة واحدة: ما يقرؤه الموظف في المعاينة قبل أن يوافق */
export const MOST_BULK = 100;

export const BULK_ACTIONS = {
  assign: { label: "أسندها إلى مندوب", permission: "couriers.supervise" },
  confirm_return: { label: "أرجعها إلى التاجر", permission: "shipments.follow_up" },
  resend: { label: "أعد إرسالها", permission: "shipments.follow_up" },
  cancel: { label: "ألغها", permission: "shipments.cancel" },
} as const satisfies Record<string, { label: string; permission: Permission }>;
export type BulkAction = keyof typeof BULK_ACTIONS;
export const BULK_ACTION_CODES = Object.keys(BULK_ACTIONS) as [BulkAction, ...BulkAction[]];

/** ما يوقف الإسناد حتى يوافق عليه من يوزع. غيره يحتاج عملاً آخر أولاً */
export const ASSIGN_QUESTIONS = {
  planned_elsewhere: "موزعة على مندوب آخر، وتُنقل منه",
  over_load: "فوق حمولة المندوب",
  cash_full: "وصل المندوب حد نقده",
} as const;
export type AssignQuestion = keyof typeof ASSIGN_QUESTIONS;
export const ASSIGN_QUESTION_CODES = Object.keys(ASSIGN_QUESTIONS) as [
  AssignQuestion,
  ...AssignQuestion[],
];

const bulkFields = z.object({
  action: z.enum(BULK_ACTION_CODES),
  items: z
    .array(z.object({ number: z.string().max(40), requestId: z.uuid() }))
    .min(1, "حدد شحنة")
    .max(MOST_BULK, `أكثر ما يُنفذ مرة واحدة ${MOST_BULK} شحنة`)
    .refine(
      (items) => new Set(items.map(({ number }) => number)).size === items.length,
      "شحنة مكررة",
    ),
  courierId: z.uuid("اختر المندوب").optional(),
  /** اليوم الذي نوزع له */
  day: z.iso.date().optional(),
  /** ما وافق عليه بعد أن قرأه في المعاينة */
  accepted: z.array(z.enum(ASSIGN_QUESTION_CODES)).default([]),
  note: optionalText(400).optional(),
});
const hasCourier = ({ action, courierId }: z.output<typeof bulkFields>) =>
  action !== "assign" || courierId !== undefined;
const hasNote = ({ action, note }: z.output<typeof bulkFields>) =>
  action === "assign" || Boolean(note);

/** السبب يُكتب بعد أن يرى من سيتغير، فلا يلزم المعاينة */
export const bulkPreviewBody = bulkFields.refine(hasCourier, {
  path: ["courierId"],
  message: "اختر المندوب",
});
export const bulkBody = bulkPreviewBody.refine(hasNote, { path: ["note"], message: "اكتب السبب" });

/**
 * - changes: تتغير.
 * - refused: لا تتغير، وسببها في message.
 * - waits: تنتظر قراراً: موافقة من ينفذ، أو جواب زبون أو تاجر.
 * - failed: عطل عندنا. تُعاد كما هي.
 */
export const BULK_OUTCOMES = ["changes", "refused", "waits", "failed"] as const;
export type BulkOutcome = (typeof BULK_OUTCOMES)[number];

export const bulkResultSchema = z.object({
  items: z.array(
    z.object({
      number: z.string(),
      outcome: z.enum(BULK_OUTCOMES),
      code: z.string().nullable(),
      message: z.string().nullable(),
    }),
  ),
  /** حمل المندوب قبلها وبعدها. للإسناد وحده */
  courier: z
    .object({
      courierId: z.uuid(),
      courierName: z.string(),
      before: z.number().int(),
      after: z.number().int(),
      load: z.number().int(),
    })
    .nullable(),
});
export type BulkResult = z.infer<typeof bulkResultSchema>;

/** مسحة في إسناد مباشر. لا تُسند حتى تُعتمد القائمة كلها */
export const pickBody = z.object({
  courierId: z.uuid(),
  day: z.iso.date(),
  code: text(120),
  /** كم مسح قبلها، فيُعرف متى تمتلئ حمولته */
  picked: z.number().int().min(0).max(MOST_BULK),
});
export const pickedSchema = z.object({
  number: z.string().nullable(),
  name: z.string().nullable(),
  /** asks: تدخل القائمة، ويُسأل عنها عند الاعتماد */
  answer: z.enum(["picked", "asks", "refused"]),
  message: z.string().nullable(),
  choices: z.array(parcelChoiceSchema).optional(),
});
export type Picked = z.infer<typeof pickedSchema>;
