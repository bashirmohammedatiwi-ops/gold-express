/** القضايا: ملف واحد لكل مشكلة، فيه صاحبها ومهلتها وما حدث فيها وقرارها */
import { z } from "zod";
import { CASE_STAGE_CODES, WAITING_FOR_CODES } from "../case-stages.ts";
import { CASE_KINDS, type CaseKind, REPORTABLE_KINDS } from "../problems.ts";
import { DIRECTIONS, STATUSES } from "../shipment.ts";
import { chargeSchema } from "./charges.ts";
import { compensationSchema } from "./compensations.ts";
import { amount, id, idText, optionalText, text } from "./fields.ts";
import { evidencePhotoSchema, photoSchema } from "./photos.ts";
import { numberParam } from "./shipments.ts";

export const CASE_OUTCOMES = {
  found: "عُثر عليها",
  lost: "أُعلن فقدانها",
  arrived: "وصلت المخزن",
  company_bears: "تحملته الشركة",
  carrier_bears: "تحملته شركة التوصيل",
  employee_bears: "تحمله الموظف",
  cash_found: "وُجد النقد",
  counted_short: "عُدّ نقده ناقصاً، وانتقلت إلى قضية النقص",
  cash_returned: "عاد لصاحبه",
  never_collected: "لم يُقبض أصلاً",
  kept_goods: "احتفظ بها من دفع",
  unclaimed: "لم يُعرف من دفعها",
  covers_debt: "سُدد منها دين المندوب",
  came_back: "عاد وسلّم نقده",
  settled: "أُنهي حسابه إدارياً",
  solved: "حُلّت",
  not_proven: "لم تثبت",
  merchant_fault: "السبب من التاجر",
  proven: "ثبتت",
  compensated: "عُوّض التاجر",
  debt_paid: "سُدد الدين",
  move_cancelled: "أُلغي نقل الفرع",
  count_undone: "أُلغي الجرد الذي ظهر فيه الفرق",
  accepted: "قُبل الاعتراض، كله أو بعضه",
  refused: "رُفض الاعتراض",
  was_delivered: "سُلّمت فعلاً",
  never_delivered: "لم تُسلَّم، ودخلت المخزن",
  was_paid: "دُفعت للتاجر من قبل",
  not_paid: "لم تُدفع له من قبل",
} as const;
export type CaseOutcome = keyof typeof CASE_OUTCOMES;
export const CASE_OUTCOME_CODES = Object.keys(CASE_OUTCOMES) as [CaseOutcome, ...CaseOutcome[]];
/** ما يكتبه من يغلقها بيده. البقية يكتبها ما حدث: مسح أو قيد أو تعويض */
export const CLOSING_OUTCOMES = ["solved", "not_proven", "merchant_fault", "proven"] as const;

/** أمانة شحنة أُلغي تسليمها، إذا لم تعد إلى من دفعها */
export const DEPOSIT_DECISIONS = [
  "never_collected",
  "kept_goods",
  "covers_debt",
  "unclaimed",
] as const;
export type DepositDecision = (typeof DEPOSIT_DECISIONS)[number];
export const isDepositDecision = (decision: string): decision is DepositDecision =>
  (DEPOSIT_DECISIONS as readonly string[]).includes(decision);
/** ما قد يكون عن جزء من الأمانة */
export const mayBePartial = (decision: string) =>
  decision === "never_collected" || decision === "covers_debt";
/** بعدها تصير الأمانة التي لم يُعرف صاحبها للشركة */
export const UNCLAIMED_DAYS = 90;

/** قرارات النقد. approve_return موافقة المدير، ثم يصرفها غيره من صندوقه */
export const CASE_DECISIONS = [
  "carrier_bears",
  "not_delivered",
  "company_bears",
  "cash_found",
  "approve_return",
  "cash_returned",
  "settle_absent",
  ...DEPOSIT_DECISIONS,
  "payer_found",
] as const;
export type CaseDecision = (typeof CASE_DECISIONS)[number];
export const CASE_DECISION_LABELS: Record<CaseDecision, string> = {
  carrier_bears: "تدفعه شركة التوصيل",
  not_delivered: "لم يُسلَّم منها شيء",
  company_bears: "تتحمله الشركة",
  cash_found: "وصل النقد إلى صندوقي",
  approve_return: "وافق على إعادته لصاحبه",
  cash_returned: "أعدته لصاحبه من صندوقي",
  settle_absent: "أنهِ حسابه إدارياً",
  never_collected: "النقد لم يُقبض أصلاً",
  kept_goods: "من دفع احتفظ بالبضاعة",
  covers_debt: "دفعها المندوب، فتسدد ما عليه",
  unclaimed: "لم يُعرف من دفعها",
  payer_found: "ظهر من دفعها",
};
export const caseDecisionBody = z
  .object({
    decision: z.enum(CASE_DECISIONS),
    /** لما قد يكون جزءاً من الأمانة. غيابه يعني كلها */
    amount: amount.min(250, "أقل مبلغ 250 د.ع").optional(),
    /** رقم الورقة التي وقّعها المندوب، مع covers_debt */
    paper: optionalText(100).default(null),
    note: optionalText(400),
  })
  .refine(({ decision, amount: part }) => part === undefined || mayBePartial(decision), {
    path: ["amount"],
    message: "هذا القرار للمبلغ كله",
  });

/** ما يُفعل بالقضية غير قرار النقد والتعويض */
export const CASE_STEPS = {
  note: "ملاحظة",
  wait: "ننتظر غيرنا",
  resume: "وصل الجواب",
  ask_decision: "اطلب قراراً",
  take: "أنا أعمل عليها",
  assign: "حوّلها",
  close: "أغلقها",
  reopen: "افتحها من جديد",
} as const;
export type CaseStep = keyof typeof CASE_STEPS;
export const CASE_STEP_CODES = Object.keys(CASE_STEPS) as [CaseStep, ...CaseStep[]];

const why = text(1000, 3);
const caseExpectations = z.object({
  expectedUserId: z.uuid().optional(),
  expectedIsMine: z.boolean().optional(),
  expectedEventId: id.nullish(),
});
export const caseStepBody = z.discriminatedUnion("step", [
  caseExpectations.extend({ step: z.literal("note"), note: why }),
  caseExpectations.extend({
    step: z.literal("wait"),
    waitingFor: z.enum(WAITING_FOR_CODES),
    note: why,
  }),
  caseExpectations.extend({ step: z.literal("resume"), note: why }),
  caseExpectations.extend({ step: z.literal("ask_decision"), note: why }),
  caseExpectations.extend({ step: z.literal("take") }),
  caseExpectations.extend({ step: z.literal("assign"), ownerId: z.uuid("اختر موظفاً"), note: why }),
  caseExpectations.extend({
    step: z.literal("close"),
    outcome: z.enum(CLOSING_OUTCOMES),
    note: why,
  }),
  caseExpectations.extend({ step: z.literal("reopen"), note: why }),
]);
export type CaseStepBody = z.infer<typeof caseStepBody>;

export const caseReportBody = z.object({
  expectedUserId: z.uuid().optional(),
  requestId: z.uuid().optional(),
  kind: z.enum(REPORTABLE_KINDS as [CaseKind, ...CaseKind[]], "اختر نوع المشكلة"),
  /** يحدد نوع المشكلة أيها لازم */
  number: numberParam.shape.number.nullable(),
  courierId: z.uuid().nullable(),
  merchantId: id.nullable(),
  /** لمن نطاقه أكثر من فرع، إذا لم تكن عن شحنة */
  branchId: id.nullable(),
  value: amount,
  note: why,
});

export const CASE_EVENTS = {
  opened: "فُتحت",
  escalated: "تجاوزت مهلتها فانتقلت",
  assigned: "صاحبها الآن",
  waited_long: "طال الانتظار، فتُحسم بما فيها",
  decided: "صدر قرار",
  compensation: "تعويض",
  charge: "خصم على موظف",
  objected: "اعترض المندوب على العدّ",
  late_cash: "وصل نقدها بعد حسمها",
  closed: "أُغلقت",
  ...CASE_STEPS,
} as const;
export type CaseEventKind = keyof typeof CASE_EVENTS;
export const CASE_EVENT_CODES = Object.keys(CASE_EVENTS) as [CaseEventKind, ...CaseEventKind[]];

export const caseEventSchema = z.object({
  id,
  at: z.string(),
  kind: z.enum(CASE_EVENT_CODES),
  /** null للنظام نفسه */
  actorName: z.string().nullable(),
  note: z.string().nullable(),
});
export type CaseEvent = z.infer<typeof caseEventSchema>;

export const caseSchema = z.object({
  id,
  kind: z.enum(CASE_KINDS),
  stage: z.enum(CASE_STAGE_CODES),
  /** درجة التصعيد، كما في ESCALATION_LEVELS */
  level: z.number().int(),
  ownerName: z.string().nullable(),
  isMine: z.boolean(),
  /** null بعد أن تُحسم */
  dueAt: z.string().nullable(),
  waitingFor: z.enum(WAITING_FOR_CODES).nullable(),
  number: z.string().nullable(),
  merchantName: z.string().nullable(),
  /** ما ظهر فيه فرق النقد: إقفال مندوب، أو نقل نقد، أو جرد صندوق */
  closingId: id.nullable(),
  transferId: id.nullable(),
  boxCheckId: id.nullable(),
  /** null للإدارة العامة */
  branchName: z.string().nullable(),
  /** من كانت بعهدته، أو من تخصه الشكوى أو النقص */
  heldByName: z.string().nullable(),
  /** null مخفي عمّن يعدّ نقدها حتى يُعدّ */
  value: z.number().int().nullable(),
  note: z.string(),
  /** null إذا فتحها النظام */
  openedByName: z.string().nullable(),
  openedAt: z.string(),
  closedAt: z.string().nullable(),
  outcome: z.enum(CASE_OUTCOME_CODES).nullable(),
  decisionNote: z.string().nullable(),
  /** ما يستطيع هذا المستخدم أن يقرره الآن في نقدها */
  decisions: z.array(z.enum(CASE_DECISIONS)),
});
export type Case = z.infer<typeof caseSchema>;

export const caseDetailSchema = caseSchema.extend({
  shipment: z
    .object({
      number: z.string(),
      status: z.enum(STATUSES),
      direction: z.enum(DIRECTIONS),
      merchantName: z.string(),
      recipientName: z.string().nullable(),
      codAmount: z.number().int().nullable(),
      declaredValue: z.number().int().nullable(),
      /** قبل الاتفاق أن يرجع منها شيء، وهي لم تُسلَّم */
      wholeAmount: z.number().int().nullable(),
      fee: z.number().int().nullable(),
      currentBranchName: z.string(),
      holderName: z.string().nullable(),
    })
    .nullable(),
  events: z.array(caseEventSchema),
  photos: z.array(evidencePhotoSchema),
  /** ما صوّره التاجر من الطرد قبل أن يسلّمه لنا */
  packed: z.array(photoSchema),
  compensations: z.array(compensationSchema),
  /** ما يستطيع هذا المستخدم أن يفعله الآن */
  steps: z.array(z.enum(CASE_STEP_CODES)),
  canPropose: z.boolean(),
  /** إجراء تحميل موظف بسببها. null إذا لم يبدأ، أو لا يحق لهذا المستخدم أن يراه */
  charge: chargeSchema.nullable(),
  /** من يمكن أن يبدأ تحميله الآن. null إذا لا يمكن */
  chargeable: z.object({ userId: z.uuid().nullable(), value: z.number().int() }).nullable(),
  /** نقص حُسم: كم بقي منه لم يصل. null لمن لا يستلمه */
  lateCash: z.number().int().nullable(),
  /** بضاعتها إذا صارت للشركة. null لمن لا يفتحها */
  goodsId: id.nullable(),
});
export type CaseDetail = z.infer<typeof caseDetailSchema>;

/** كما في أزرار شاشة القضايا */
export const CASE_VIEWS = {
  mine: "دورك",
  working: "عند الموظفين",
  waiting: "ننتظر غيرنا",
  deciding: "تنتظر قراراً",
  closed: "أُغلقت",
} as const;
export type CaseView = keyof typeof CASE_VIEWS;
export const CASE_VIEW_CODES = Object.keys(CASE_VIEWS) as [CaseView, ...CaseView[]];

export const caseListQuery = z.object({
  view: z.enum(CASE_VIEW_CODES).optional(),
  branchId: idText.optional(),
  open: z.stringbool().optional(),
  late: z.stringbool().optional(),
  kind: z.enum(CASE_KINDS).optional(),
  number: numberParam.shape.number.optional(),
  /** من آخر صف في الصفحة السابقة */
  cursor: z.string().max(60).optional(),
});
export const caseListSchema = z.object({
  items: z.array(caseSchema),
  nextCursor: z.string().nullable(),
});
export const caseCountsSchema = z.object({
  views: z.record(z.enum(CASE_VIEW_CODES), z.number().int()),
  late: z.number().int(),
  /** أين تكررت في آخر 30 يوماً، الأكثر أولاً */
  repeated: z.array(
    z.object({
      branchId: id,
      branchName: z.string(),
      kind: z.enum(CASE_KINDS),
      count: z.number().int(),
    }),
  ),
});
export type CaseCounts = z.infer<typeof caseCountsSchema>;
/** موظف يُحوّل إليه، أو تخصه المشكلة */
export const casePersonSchema = z.object({ id: z.uuid(), name: z.string(), role: z.string() });
export type CasePerson = z.infer<typeof casePersonSchema>;
export const casePeopleQuery = z.object({
  q: text(100, 2),
  purpose: z.literal("charge").optional(),
  offset: z.coerce.number().int().nonnegative().max(2_147_483_647).optional(),
});
