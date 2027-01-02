/** حساب صاحب التاجر ما دامت الرسائل مغلقة: يُفعَّل بحضوره في الفرع، وتوافق عليه الإدارة العامة */
import { z } from "zod";

import { id, instant, phoneSchema, text } from "./fields.ts";
import { PAYOUT_METHODS } from "./payouts.ts";
import { photoSchema } from "./photos.ts";

/** بماذا يؤكد صاحب الحساب: رمز برسالة، أو من تطبيق المصادقة، أو كلمة سره والرموز مطفأة */
export const CODE_SOURCES = ["message", "app", "password"] as const;
export type CodeSource = (typeof CODE_SOURCES)[number];
export const codeFromSchema = z.object({ from: z.enum(CODE_SOURCES) });
/** رمز صاحب الحساب يطلبه غيره. آخر رقمين من هاتفه */
export const ownerCodeSchema = codeFromSchema.extend({ tail: z.string() });
export type OwnerCodeSent = z.infer<typeof ownerCodeSchema>;

export const ACTIVATION_STATES = {
  /** ينتظر أن يختار كلمته ويربط تطبيق المصادقة */
  started: "بدأ",
  /** ربط تطبيقه، وبقيت صورة الورقة */
  set_up: "ينتظر الورقة",
  sent: "عند الإدارة العامة",
  approved: "مفعّل",
  refused: "مرفوض",
} as const;
export type ActivationState = keyof typeof ACTIVATION_STATES;
const STATE_CODES = Object.keys(ACTIVATION_STATES) as [ActivationState, ...ActivationState[]];

/** كم مرة اتصلنا به ولم يرد */
const calls = { tries: z.number().int(), triedAt: instant.nullable() };

export const activationSchema = z.object({
  id,
  merchantId: id,
  merchantName: z.string(),
  branchId: id,
  branchName: z.string(),
  state: z.enum(STATE_CODES),
  /** الرقم الذي يدخل به */
  phone: z.string(),
  /** المسجل في عقده قبل التفعيل. الاتصال به وحده */
  contractPhone: z.string(),
  /** آخر من بدّل رقم العقد من عندنا. قد لا يكون رقم التاجر */
  phoneChange: z.object({ byName: z.string().nullable(), at: instant }).nullable(),
  startedByName: z.string(),
  startedAt: z.string(),
  photo: photoSchema.nullable(),
  ...calls,
  /** بدأه أو أرفق ورقته، فلا يوافق عليه */
  isMine: z.boolean(),
  decidedByName: z.string().nullable(),
  decidedAt: z.string().nullable(),
  /** ماذا قال في الاتصال */
  note: z.string().nullable(),
});
export type Activation = z.infer<typeof activationSchema>;
/** isNeeded: الرسائل مغلقة، فلا يدخل صاحب الحساب إلا بعد تفعيل */
export const activationPageSchema = z.object({
  isNeeded: z.boolean(),
  /** يربط فيه تطبيق المصادقة. false والرموز مطفأة: تكفيه كلمته */
  linksApp: z.boolean(),
  latest: activationSchema.nullable(),
});
export type ActivationPage = z.infer<typeof activationPageSchema>;

/** phone لمن تبدل رقمه */
export const activationStartBody = z.object({ phone: phoneSchema.nullable() });
/** الكلمة تظهر مرة واحدة، وتنتهي بعد يوم */
export const activationStartedSchema = z.object({
  activation: activationSchema,
  temporaryPassword: z.string(),
});
export type ActivationStarted = z.infer<typeof activationStartedSchema>;
/** ما يراه صاحب الحساب في تطبيقه ما دام موقوفاً. callTail آخر رقم عقده: نتصل به عليه */
export const ownActivationSchema = z.object({
  linkedAt: instant.nullable(),
  signedAt: instant.nullable(),
  callTail: z.string(),
  branchName: z.string(),
  branchPhone: z.string().nullable(),
});
export type OwnActivation = z.infer<typeof ownActivationSchema>;
/** null: حسابه مفتوح */
export const ownActivationPageSchema = z.object({ now: ownActivationSchema.nullable() });
export type OwnActivationPage = z.infer<typeof ownActivationPageSchema>;

export const CALL_ANSWERS = ["confirmed", "denied", "no_answer"] as const;
export type CallAnswer = (typeof CALL_ANSWERS)[number];
/** note ما قاله التاجر في الاتصال. من لم يرد لا يُكتب له شيء */
export const callDecisionBody = z.discriminatedUnion("answer", [
  z.object({ answer: z.enum(["confirmed", "denied"]), note: text(300, 3) }),
  z.object({ answer: z.literal("no_answer") }),
]);
export type CallDecision = z.output<typeof callDecisionBody>;

const payee = { method: z.enum(PAYOUT_METHODS), receivers: z.array(z.string()) };
/** من يستلم مال التاجر، غيّره صاحب الحساب برمزه وينتظر موافقتنا */
export const payeeRequestSchema = z.object({
  id,
  merchantId: id,
  merchantName: z.string(),
  branchName: z.string(),
  /** المسجل في عقده */
  contractPhone: z.string(),
  askedByName: z.string(),
  askedAt: z.string(),
  ...calls,
  now: z.object(payee),
  wanted: z.object(payee),
});
export type PayeeRequest = z.infer<typeof payeeRequestSchema>;

/** ما ينتظر اتصالاً من الإدارة العامة بالتجار */
export const merchantApprovalsSchema = z.object({
  activations: z.array(activationSchema),
  payees: z.array(payeeRequestSchema),
});
export type MerchantApprovals = z.infer<typeof merchantApprovalsSchema>;
