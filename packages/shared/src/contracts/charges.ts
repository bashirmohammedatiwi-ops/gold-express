/** تحميل موظف مبلغاً: من فتح الإجراء حتى آخر قسط */
import { z } from "zod";
import {
  CHARGE_FAULT_CODES,
  CHARGE_GROUND_CODES,
  CHARGE_STAGE_CODES,
  CHARGE_STEP_CODES,
  CHARGE_STEPS,
} from "../charges.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";

const why = text(1000, 3);
const money = amount.min(250, "أقل مبلغ 250 د.ع");

export const chargeBody = z.object({
  /** من يُحمّل. في نقص النقد صاحبه وحده */
  userId: z.uuid("اختر موظفاً"),
  ground: z.enum(CHARGE_FAULT_CODES, "اختر ما ثبت عليه"),
  /** ما حدث ودليله، كما يصل الموظف */
  reason: why,
});

/** المبلغ وكيف يُسدد. الموظف يوافق على الثلاثة معاً */
const plan = { amount: money, monthlyWage: money, instalment: money };
/** الورقة التي وقّعها إذا سجّلها غيره */
const paper = optionalText(100);

export const chargeStepBody = z.discriminatedUnion("step", [
  z.object({ step: z.literal("reply"), note: why }),
  z.object({ step: z.literal("decide"), ...plan, note: why }),
  z.object({ step: z.literal("drop"), note: why }),
  z.object({ step: z.literal("object"), note: why }),
  z.object({ step: z.literal("review"), ...plan, note: why }),
  z.object({ step: z.literal("agree"), paper }),
  z.object({ step: z.literal("rule"), ...plan, paper, note: why }),
  /** remaining ما كان على الشاشة، فلا تُسجل دفعة مرتين */
  z.object({ step: z.literal("pay"), amount: money, remaining: amount }),
  z.object({ step: z.literal("deduct"), amount: money, remaining: amount }),
  z.object({ step: z.literal("refund") }),
]);
export type ChargeStepBody = z.infer<typeof chargeStepBody>;

export const CHARGE_EVENTS = {
  opened: "اقتُرح الخصم",
  no_reply: "انتهت مهلة الرد ولم يرد",
  accepted: "انتهت مهلة الاعتراض",
  relieved: "سقط عنه ما وُجد",
  from_deposit: "سُدد من نقد دفعه من ماله",
  ...CHARGE_STEPS,
  reply: "رد الموظف",
} as const;
export type ChargeEventKind = keyof typeof CHARGE_EVENTS;
export const CHARGE_EVENT_CODES = Object.keys(CHARGE_EVENTS) as [
  ChargeEventKind,
  ...ChargeEventKind[],
];

export const chargeSchema = z.object({
  id,
  caseId: id,
  userId: z.uuid(),
  userName: z.string(),
  branchName: z.string().nullable(),
  ground: z.enum(CHARGE_GROUND_CODES),
  reason: z.string(),
  stage: z.enum(CHARGE_STAGE_CODES),
  /** أكثر ما يمكن أن يُحمّله */
  value: z.number().int(),
  /** null قبل القرار */
  amount: z.number().int().nullable(),
  monthlyWage: z.number().int().nullable(),
  instalment: z.number().int().nullable(),
  /** السالب مال له عندنا */
  remaining: z.number().int(),
  paid: z.number().int(),
  /** نهاية مهلة هذه المرحلة، أو موعد القسط القادم */
  dueAt: z.string().nullable(),
  openedByName: z.string(),
  openedAt: z.string(),
  decidedByName: z.string().nullable(),
  /** عن تعويض دفعناه لتاجر، وليس نقص نقد */
  isForCompensation: z.boolean(),
  /** أمانات من الإقفال نفسه لم تُحسم، فقد يصغر النقص */
  deposits: z.number().int(),
  /** ما يستطيع هذا المستخدم أن يفعله الآن */
  steps: z.array(z.enum(CHARGE_STEP_CODES)),
});
export type Charge = z.infer<typeof chargeSchema>;

export const chargeEventSchema = z.object({
  id,
  at: z.string(),
  kind: z.enum(CHARGE_EVENT_CODES),
  /** null للنظام نفسه */
  actorName: z.string().nullable(),
  amount: z.number().int().nullable(),
  paper: z.string().nullable(),
  note: z.string().nullable(),
});
export type ChargeEvent = z.infer<typeof chargeEventSchema>;
export const chargeDetailSchema = chargeSchema.extend({ events: z.array(chargeEventSchema) });
export type ChargeDetail = z.infer<typeof chargeDetailSchema>;

export const CHARGE_VIEWS = {
  deciding: "قيد القرار",
  consent: "تنتظر موافقتهم",
  paying: "يسددون",
  done: "انتهت",
} as const;
export type ChargeView = keyof typeof CHARGE_VIEWS;
export const CHARGE_VIEW_CODES = Object.keys(CHARGE_VIEWS) as [ChargeView, ...ChargeView[]];
export const chargeListQuery = z.object({
  view: z.enum(CHARGE_VIEW_CODES),
  branchId: idText.optional(),
  cursor: idText.optional(),
});
export const chargeListSchema = z.object({
  items: z.array(chargeSchema),
  nextCursor: z.number().int().nullable(),
});

/** نقد وصل بعد أن حُسم نقصه */
export const lateCashBody = z.object({ amount: money, remaining: amount, note: why });
