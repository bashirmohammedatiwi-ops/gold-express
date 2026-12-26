/** بعد نقل الفرع: كشف التاجر وجوابه، وقرار الإدارة فيه، وما يُصحح أو يُضاف بموافقة اثنين */
import { z } from "zod";
import { normalizeCode } from "../parcel-code.ts";
import {
  amount,
  id,
  idText,
  instant,
  MAX_AMOUNT,
  optionalText,
  phoneSchema,
  text,
} from "./fields.ts";
import { OPENING_CALL_RESULTS } from "./openings.ts";
import { photoSchema } from "./photos.ts";

const sum = z.number().int();
const signed = z
  .number("اكتب المبلغ")
  .int("المبلغ بالدينار بلا كسور")
  .min(-MAX_AMOUNT)
  .max(MAX_AMOUNT);
const shown = z.string().nullable();

export const OPENING_ANSWERS = ["agreed", "objected"] as const;

// ─── كشف التاجر في تطبيقه ───
export const ownObjectionSchema = z.object({
  id,
  /** سطره في الكشف. null لشحنة لم يجدها فيه */
  dueId: id.nullable(),
  /** رقم الشحنة في النظام القديم، أو سبب السطر */
  label: z.string(),
  written: sum.nullable(),
  said: sum,
  /** ما قبلته الإدارة من الفرق. null قبل أن تقرر */
  accepted: sum.nullable(),
});
export const ownOpeningSchema = z.object({
  openedAt: instant,
  branchName: z.string(),
  /** مجموع ما نُقل له، وعدد أسطره */
  balance: sum,
  /** ما زاد أو نقص بعد النقل: تصحيح، أو اعتراض قُبل. أسطره مع أسطر كشفه */
  correctedBy: sum,
  lineCount: sum,
  shipmentCount: sum,
  /** اتصلت به الإدارة وتأكدت. قبله لا يكفي جوابه وحده */
  isConfirmed: z.boolean(),
  answer: z.enum(OPENING_ANSWERS).nullable(),
  answeredByName: shown,
  objectUntil: instant,
  objections: z.array(ownObjectionSchema),
});
export type OwnOpening = z.infer<typeof ownOpeningSchema>;
export const ownOpeningRequestSchema = z.object({
  id,
  amount: sum.nullable(),
  reason: z.string(),
  /** شحنة وُجدت: رقمها القديم، ومبلغها، وهل نقول إنه قبضه */
  shipment: z.object({ oldNumber: z.string(), cash: amount, wasPaid: z.boolean() }).nullable(),
});
export const ownOpeningPageSchema = z.object({
  /** null لمن لم يُنقل له رصيد */
  statement: ownOpeningSchema.nullable(),
  /** تنتظر موافقته: تصحيح ينقص حقه، أو شحنة له لم تكن في الملف */
  requests: z.array(ownOpeningRequestSchema),
});
export type OwnOpeningPage = z.infer<typeof ownOpeningPageSchema>;

const objectionBody = z.object({
  /** سطر من كشفه. null لما لم يجده فيه */
  dueId: id.nullable(),
  /** رقم الشحنة القديم إذا لم تكن في الكشف */
  oldNumber: optionalText(40).transform((v) => v && normalizeCode(v)),
  /** ما يراه صحيحاً. سالب لما عليه */
  said: signed,
  note: text(400, 5),
});
export const openingAnswerBody = z.discriminatedUnion("answer", [
  z.object({ answer: z.literal("agreed") }),
  z.object({
    answer: z.literal("objected"),
    objections: z.array(objectionBody).min(1, "اكتب ما تعترض عليه").max(50),
  }),
]);
export const openingConsentBody = z.object({ agree: z.boolean() });

// ─── عند الموظفين ───
export const STATEMENT_VIEW_LABELS = {
  silent: "لم يجيبوا",
  unconfirmed: "لم تتأكد منهم الإدارة",
  objected: "اعترضوا",
  agreed: "وافقوا",
} as const;
export type StatementView = keyof typeof STATEMENT_VIEW_LABELS;
export const STATEMENT_VIEWS = Object.keys(STATEMENT_VIEW_LABELS) as [
  StatementView,
  ...StatementView[],
];
export const openingStatementsQuery = z.object({
  openingId: idText,
  view: z.enum(STATEMENT_VIEWS).optional(),
  cursor: idText.optional(),
});
export const openingStatementSchema = z.object({
  merchantId: id,
  merchantName: z.string(),
  balance: sum,
  /** جوابه حين اتصلت به الإدارة ليلة النقل. تراه الإدارة وحدها، ويقرؤه من يتأكد بعدها */
  call: z
    .object({ result: z.enum(OPENING_CALL_RESULTS), amount: sum, note: shown, byName: z.string() })
    .nullable(),
  isConfirmed: z.boolean(),
  confirmedByName: shown,
  answer: z.enum(OPENING_ANSWERS).nullable(),
  answeredAt: instant.nullable(),
  answeredByName: shown,
  /** رقم الورقة التي وقّعها، إذا لم يجب من تطبيقه */
  paper: shown,
  paperPhoto: photoSchema.nullable(),
});
export type OpeningStatement = z.infer<typeof openingStatementSchema>;
export const openingStatementListSchema = z.object({
  items: z.array(openingStatementSchema),
  nextCursor: id.nullable(),
});
export type OpeningStatementList = z.infer<typeof openingStatementListSchema>;
export const openingConfirmBody = z.object({ note: text(400, 5) });
/** رقم الورقة، والصورة هي جسم الطلب */
export const openingPaperQuery = z.object({ paper: text(60) });

/** ما يُقرأ من ملصق القطعة */
export const openingParcelFields = z.object({
  storeId: id.nullable(),
  recipientName: optionalText(120),
  recipientPhone: phoneSchema,
  areaId: id,
  address: text(300),
  pieces: z.number().int().min(1).max(99),
  visits: z.number().int().min(0).max(20),
});
export type OpeningParcelFields = z.output<typeof openingParcelFields>;

/** قرار الإدارة في قضايا الرصيد القديم */
export const openingDecisionBody = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("objection"),
    /** ما يُقبل من كل فرق. ما لم يُذكر يُرفض */
    accepted: z.array(z.object({ objectionId: id, amount: signed })).max(50),
    /** بلا وثيقة الشك لصالح التاجر، حتى حد */
    document: optionalText(120),
    note: text(400, 5),
  }),
  z.object({ decision: z.literal("delivered"), note: text(400, 5) }),
  z.object({
    decision: z.literal("never_delivered"),
    /** صاحب الصندوق الذي عُدّ فيه نقدها ليلة النقل، وما نقص منه بسببها. الباقي أمانة لمن دفعه */
    boxOwnerId: z.uuid(),
    missing: amount,
    /** كما على ملصقها: الملف لم يذكرها بين المفتوحة */
    shipment: openingParcelFields,
    note: text(400, 5),
  }),
  z.object({ decision: z.literal("not_paid"), note: text(400, 5) }),
  z.object({ decision: z.literal("was_paid"), document: text(120), note: text(400, 5) }),
]);
export type OpeningDecisionBody = z.output<typeof openingDecisionBody>;

export const OPENING_DECISION_LABELS = {
  objection: "احكم في الاعتراض",
  delivered: "سُلّمت فعلاً",
  never_delivered: "لم تُسلّم، تدخل المخزن",
  not_paid: "لم يُدفع ثمنها",
  was_paid: "دُفع ثمنها في القديم",
} as const satisfies Record<OpeningDecisionBody["decision"], string>;
export type OpeningDecision = keyof typeof OPENING_DECISION_LABELS;
const DECISION_CODES = Object.keys(OPENING_DECISION_LABELS) as [
  OpeningDecision,
  ...OpeningDecision[],
];
/** ما في القضية غير وصفها، وما يستطيع القارئ أن يقرره الآن */
export const caseOpeningSchema = z.object({
  merchantId: id,
  decisions: z.array(z.enum(DECISION_CODES)),
  /** لماذا لا يقررها هو. null إذا كانت له أو انتهت */
  refusal: shown,
  objections: z.array(ownObjectionSchema.extend({ note: z.string() })),
  parcel: z.object({ oldNumber: z.string(), cash: amount, fee: amount }).nullable(),
  /** أصحاب الصناديق المعدودة ليلة النقل */
  boxes: z.array(z.object({ id: z.uuid(), name: z.string() })),
});
export type CaseOpening = z.infer<typeof caseOpeningSchema>;

export const OPENING_MOVE_KINDS = {
  objection: "اعتراض مقبول",
  case: "قرار في قضية",
  correction: "تصحيح رصيد تاجر",
  shipment: "شحنة ليست في الملف",
  office: "مصرف الإدارة أو صندوقها",
} as const;
export type OpeningMoveKind = keyof typeof OPENING_MOVE_KINDS;
export const OPENING_MOVE_CODES = Object.keys(OPENING_MOVE_KINDS) as [
  OpeningMoveKind,
  ...OpeningMoveKind[],
];
export const OPENING_MOVE_STATUS_LABELS = {
  waiting: "ينتظر الموافقة",
  done: "نُفّذ",
  refused: "رُفض",
} as const;
export type OpeningMoveStatus = keyof typeof OPENING_MOVE_STATUS_LABELS;
export const OPENING_MOVE_STATUSES = Object.keys(OPENING_MOVE_STATUS_LABELS) as [
  OpeningMoveStatus,
  ...OpeningMoveStatus[],
];

export const WAS_PAID = {
  no: "لم تُدفع للتاجر",
  yes: "دُفعت له في القديم",
  unknown: "لا يوجد ما يثبت",
} as const;
export type WasPaid = keyof typeof WAS_PAID;
const WAS_PAID_CODES = Object.keys(WAS_PAID) as [WasPaid, ...WasPaid[]];

/** ما نعرفه عن شحنة لم تكن في الملف. الأجرة أجرتها في القديم */
export const openingShipmentFields = openingParcelFields.extend({
  oldNumber: text(40).transform(normalizeCode),
  cash: amount,
  fee: amount,
  wasPaid: z.enum(WAS_PAID_CODES),
  /** من أين عرفنا: وصل، أو دفتر، أو كشف الفرع المرسل */
  evidence: text(400, 5),
});
export type OpeningShipmentFields = z.output<typeof openingShipmentFields>;

const why = {
  /** يصنعه الجهاز، فلا تُسجل ضغطتان مرتين */
  requestId: z.uuid(),
  reason: text(300, 5),
};
export const openingMoveBody = z.discriminatedUnion("kind", [
  z.object({ ...why, kind: z.literal("correction"), merchantId: id, amount: signed }),
  z.object({
    ...{ kind: z.literal("shipment"), merchantId: id, branchId: id },
    ...{ requestId: why.requestId, shipment: openingShipmentFields },
  }),
  z.object({
    ...{ ...why, kind: z.literal("office"), amount: signed },
    paper: text(60),
    account: z.enum(["bank", "cash_box"]),
    /** صاحب الصندوق */
    userId: z.uuid().nullable(),
    /** أرسلها فرع لم ينتقل، أو أُرسلت إليه. null لما كان عند الإدارة من البداية */
    fromBranchId: id.nullable(),
  }),
]);
export type OpeningMoveBody = z.output<typeof openingMoveBody>;
export const openingRefuseBody = z.object({ reason: text(400, 5) });

export const openingMovesQuery = z.object({
  branchId: idText.optional(),
  status: z.enum(OPENING_MOVE_STATUSES).optional(),
  cursor: idText.optional(),
});
export const openingMoveSchema = z.object({
  id,
  kind: z.enum(OPENING_MOVE_CODES),
  status: z.enum(OPENING_MOVE_STATUSES),
  at: instant,
  /** وفرع لم ينتقل لنقد وصل منه */
  branchName: shown,
  merchantId: id.nullable(),
  merchantName: shown,
  /** لصالح التاجر، أو زيادة في نقد الإدارة. null لشحنة لا مال معها */
  amount: sum.nullable(),
  oldNumber: shown,
  /** شحنة لم تكن في الملف: من يوافق يعرف مبلغها وهل دُفع */
  shipment: z.object({ cash: amount, fee: amount, wasPaid: z.enum(WAS_PAID_CODES) }).nullable(),
  /** أين نقد الإدارة: البنك، أو صندوق فلان */
  cashPlace: shown,
  reason: z.string(),
  /** سند النقد، أو ما وقّعه التاجر بدل جوابه من تطبيقه */
  paper: shown,
  paperPhoto: photoSchema.nullable(),
  preparedByName: z.string(),
  branchByName: shown,
  officeByName: shown,
  merchantByName: shown,
  /** ينقصه جواب التاجر */
  needsMerchant: z.boolean(),
  refusedByName: shown,
  refuseReason: shown,
  /** يسجّل ورقة وقّعها التاجر */
  maySign: z.boolean(),
  mayApprove: z.boolean(),
  mayRefuse: z.boolean(),
});
export type OpeningMove = z.infer<typeof openingMoveSchema>;
export const openingMoveListSchema = z.object({
  items: z.array(openingMoveSchema),
  nextCursor: id.nullable(),
});
export type OpeningMoveList = z.infer<typeof openingMoveListSchema>;

/** نقد القديم عند صاحبه. مبلغه لا يُعرض: يُعدّ مع صندوقه بلا أن يعرف الدفتر */
export const oldCashParam = z.object({ ownerId: z.uuid() });
export const oldCashSchema = z.object({
  ownerId: z.uuid(),
  ownerName: z.string(),
  canMerge: z.boolean(),
});
export type OldCash = z.infer<typeof oldCashSchema>;
