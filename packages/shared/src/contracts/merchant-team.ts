/** دخول التاجر وموظفيه، وإدارة فريقه */
import { z } from "zod";
import { GOVERNORATE_CODES } from "../governorates.ts";
import { HIRED_JOBS, MEMBER_JOBS, OPTIONAL_POWERS } from "../merchant-team.ts";
import { toLatinDigits } from "../phone.ts";
import { mfaSetupSchema, passwordSchema } from "./auth.ts";
import { amount, id, idText, phoneSchema, text } from "./fields.ts";
import { CODE_SOURCES } from "./merchant-activation.ts";

const NOT_SIX = "الرمز 6 أرقام";
const plain = (value: string): string => toLatinDigits(value).replace(/[\s-]/g, "");
export const phoneCode = z
  .string()
  .transform(plain)
  .refine((value) => /^\d{6}$/.test(value), NOT_SIX);
/** ما يؤكد به صاحب الحساب تغييراً: رمزه، أو كلمة سره والرموز مطفأة. لا يُمس، فالكلمة قد تكون أرقاماً وشرطات */
export const ownerProof = z.string().min(1, "أكد أنك أنت").max(128);
export function sixDigits(typed: string): string {
  const digits = plain(typed);
  return /^\d{6}$/.test(digits) ? digits : "";
}

export const memberCodeBody = z.object({ phone: phoneSchema });
/** أول دخول، ونسيان كلمة السر: من يثبت هاتفه يختار كلمة جديدة */
export const memberPasswordBody = z.object({
  phone: phoneSchema,
  code: phoneCode,
  password: passwordSchema,
});
export const memberLoginBody = z.object({
  phone: phoneSchema,
  password: z.string().min(1, "اكتب كلمة السر").max(128),
  /** على الجهاز الجديد فقط */
  code: phoneCode.optional(),
  /** بدل الكلمة المؤقتة */
  newPassword: passwordSchema.optional(),
});
/** ما بقي قبل أن يدخل. الكلمة صحيحة في كل الأحوال */
export const memberLoginSchema = z.object({
  /** الجهاز جديد، فأُرسل رمز إلى الهاتف، أو ننتظر رمز تطبيق المصادقة */
  needsCode: z.boolean(),
  codeFrom: z.enum(CODE_SOURCES),
  /** كلمته مؤقتة، فيختار غيرها */
  needsPassword: z.boolean(),
  /** بعد كلمته يربط تطبيق المصادقة: هو صاحب الحساب والرسائل مغلقة */
  linksApp: z.boolean(),
  /** يربط به تطبيق المصادقة، ثم يكتب أول رمز منه */
  setup: mfaSetupSchema.nullable(),
  /** الجهاز جديد والرموز مطفأة: يوافق عليه من جهازه الأول، ثم يُعاد الدخول نفسه */
  needsApproval: z.boolean(),
});
export type MemberLogin = z.infer<typeof memberLoginSchema>;
/** جهاز ينتظر صاحب الحساب. name مثل «Chrome على Windows» */
export const newDeviceSchema = z.object({ id: z.uuid(), name: z.string(), askedAt: z.string() });
export type NewDevice = z.infer<typeof newDeviceSchema>;
export const memberChoiceBody = z.object({ memberId: id });

export const memberStoreSchema = z.object({ id, name: z.string() });
export const memberPlaceSchema = z.object({
  memberId: id,
  merchantName: z.string(),
  job: z.enum(MEMBER_JOBS),
});
export const memberInviteSchema = memberPlaceSchema.extend({ endsAt: z.string() });
/** ما يستطيعه وما لا يستطيعه بجملتين، من عمله ومما فُتح له */
const sentences = { canText: z.string(), cannotText: z.string() };
export const memberNowSchema = memberPlaceSchema.extend({
  ...sentences,
  fullName: z.string(),
  merchantId: id,
  isMerchantActive: z.boolean(),
  /** لم توافق الإدارة على تفعيل حسابه بعد: يسجل الشحنات فقط */
  isHeld: z.boolean(),
  powers: z.array(z.enum(OPTIONAL_POWERS)),
  allStores: z.boolean(),
  stores: z.array(memberStoreSchema),
  onlyOwn: z.boolean(),
  /** فارغة: كل المحافظات */
  governorates: z.array(z.enum(GOVERNORATE_CODES)),
  discountPerShipment: z.number().int(),
  discountPerDay: z.number().int(),
  /** قاعدة المتجر للشحنة الجديدة: يفتحها الزبون قبل الدفع */
  allowOpen: z.boolean(),
  /** حساب شريك يعمل، وهذا الموظف يرى كل متاجره، فيرى تجاره أيضاً */
  isPartner: z.boolean(),
  /** تُحفظ مع ما يُكتب بلا إنترنت، فيُعرف كاتبه ولو خرج من عمله قبل أن يصل */
  writerPass: z.string(),
});
export const memberMeSchema = z.object({
  phone: z.string(),
  /** أين يعمل، ليختار أو يبدّل */
  places: z.array(memberPlaceSchema),
  invites: z.array(memberInviteSchema),
  /** عند من يعمل الآن */
  current: memberNowSchema.nullable(),
});
export type MemberMe = z.infer<typeof memberMeSchema>;

const work = {
  job: z.enum(HIRED_JOBS, "اختر العمل"),
  /** غائب يعني صلاحيات العمل كما هي */
  powers: z.array(z.enum(OPTIONAL_POWERS)).optional(),
  storeIds: z.array(id).max(200),
  onlyOwn: z.boolean().default(false),
  /** زبائن هذه المحافظات وحدها، وفارغة يعني كلها. غائب يعني كما هي، فلا تمحوها نسخة قديمة */
  governorates: z.array(z.enum(GOVERNORATE_CODES)).max(GOVERNORATE_CODES.length).optional(),
  /** غائب عند الإضافة أو تبديل العمل يعني الحد الأصلي */
  discountPerShipment: amount.optional(),
  discountPerDay: amount.optional(),
};
/** رمز جديد على هاتف صاحب الحساب، لما لا يكفي له هاتف مفتوح */
const ownerCode = ownerProof.optional();
/** رقم جديد لصاحب الحساب: رمز وصل الجديد، ورمز وصل رقمه الآن */
export const newOwnerPhoneBody = z.object({
  phone: phoneSchema,
  newCode: phoneCode,
  code: phoneCode,
});
export const teamAddBody = z.object({
  ...work,
  fullName: text(120, 2),
  phone: phoneSchema,
  code: ownerCode,
});
export const teamChangeBody = z.object({ ...work, fullName: text(120, 2), code: ownerCode });

export const teamMemberSchema = z.object({
  id,
  fullName: z.string(),
  phone: z.string(),
  job: z.enum(MEMBER_JOBS),
  powers: z.array(z.enum(OPTIONAL_POWERS)),
  allStores: z.boolean(),
  stores: z.array(memberStoreSchema),
  onlyOwn: z.boolean(),
  governorates: z.array(z.enum(GOVERNORATE_CODES)),
  discountPerShipment: z.number().int(),
  discountPerDay: z.number().int(),
  state: z.enum(["active", "invited", "invite_ended", "stopped"]),
  stopReason: z.enum(["team", "support", "idle"]).nullable(),
  lastSeenAt: z.string().nullable(),
  ...sentences,
  /** هل يديره من يقرأ القائمة؟ */
  canManage: z.boolean(),
});
export type TeamMember = z.infer<typeof teamMemberSchema>;
/** كما يراه موظفنا */
export const merchantMemberSchema = teamMemberSchema.extend({
  /** وصل رقمه حد اليوم، فلا يصله رمز حتى يفتحه الدعم أو يأتي الغد */
  codesBlocked: z.boolean(),
});
export type MerchantMember = z.infer<typeof merchantMemberSchema>;
export const teamSchema = z.object({
  members: z.array(teamMemberSchema),
  /** ما يستطيع القارئ أن يعطيه، ومن أي متاجر */
  jobs: z.array(z.enum(HIRED_JOBS)),
  stores: z.array(memberStoreSchema),
  /** app: الرسائل مغلقة، فيعطي موظفه كلمة مؤقتة بدل الدعوة، ولا يفتح له المال */
  codeFrom: z.enum(CODE_SOURCES),
});
export type Team = z.infer<typeof teamSchema>;
/** null: للرقم حساب في التطبيق فيدخل بكلمته ويقبل الدعوة، أو الرسائل تعمل */
export const temporaryPasswordSchema = z.object({ temporaryPassword: z.string().nullable() });
export const teamAddedSchema = temporaryPasswordSchema.extend({ id });
export type TeamAdded = z.infer<typeof teamAddedSchema>;

/** memberId غائب: الفريق كله */
export const teamLogQuery = z.object({
  cursor: idText.optional(),
  memberId: idText.optional(),
});
export const teamLogEntry = z.object({
  id: z.number().int(),
  at: z.string(),
  actorName: z.string().nullable(),
  action: z.string(),
  /** ما حدث بكلماتنا، فلا يعجز تطبيق قديم عن فعل جديد */
  title: z.string(),
  entityLabel: z.string().nullable(),
});
export type TeamLog = z.infer<typeof teamLogEntry>;
export const teamLogSchema = z.object({
  items: z.array(teamLogEntry),
  nextCursor: z.number().nullable(),
});

export const phoneClashSchema = z.object({
  id,
  phone: z.string(),
  side: z.enum(["staff", "merchant"]),
  fullName: z.string(),
  merchantName: z.string().nullable(),
  branchName: z.string().nullable(),
  askedByName: z.string(),
  askedAt: z.string(),
  isAllowed: z.boolean().nullable(),
  note: z.string().nullable(),
  decidedByName: z.string().nullable(),
});
export type PhoneClash = z.infer<typeof phoneClashSchema>;
/** من طلب الإيقاف وكيف تأكدنا منه */
/** سبب ما نفعله في فريق التاجر، وكيف عرفنا أنه صاحبه */
export const supportNoteBody = z.object({ note: text(300, 3) });
