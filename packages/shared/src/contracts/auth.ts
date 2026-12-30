/** الدخول والجلسات وأمان الحساب */
import { z } from "zod";
import { PERMISSIONS } from "../access.ts";
import { AUDIT_ACTION_CODES } from "../audit-actions.ts";
import { toLatinDigits } from "../phone.ts";
import { id, phoneSchema } from "./fields.ts";
import { accountSchema } from "./users.ts";

export const PASSWORD_MIN = 10;
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `كلمة السر ${PASSWORD_MIN} أحرف على الأقل`)
  .max(128, "كلمة السر طويلة جداً");

export const loginBody = z.object({
  phone: phoneSchema,
  password: z.string().min(1, "اكتب كلمة السر").max(128),
});
export const mfaBody = z.object({
  code: z
    .string()
    .transform((v) => toLatinDigits(v).replace(/[\s-]/g, "").toUpperCase())
    .refine((v) => /^(\d{6}|[A-Z2-7]{10})$/.test(v), "الرمز 6 أرقام"),
});
export const changePasswordBody = z.object({
  currentPassword: z.string().min(1, "اكتب كلمة السر الحالية").max(128),
  newPassword: passwordSchema,
});

/** device: هاتف مندوب ينتظر موافقة مديره · device_refused: لم يوافق عليه · mfa: ينتظر رمز التحقق · change_password: كلمة سر مؤقتة · setup_mfa: التحقق إلزامي ولم يُفعّل بعد */
export const STAGES = [
  "device",
  "device_refused",
  "mfa",
  "change_password",
  "setup_mfa",
  "ready",
] as const;
export type Stage = (typeof STAGES)[number];

export const meSchema = z.object({
  stage: z.enum(STAGES),
  user: accountSchema.extend({
    permissions: z.array(z.enum(PERMISSIONS)),
    /** فرعه لم ينتقل بعد من النظام القديم، فتظهر له شاشة النقل */
    isMoving: z.boolean(),
  }),
  /** يعمل الآن بتغطية، فدوره وفرعه أعلاه منها. null لعمله الأصلي */
  cover: z.object({ id, endsOn: z.string() }).nullable(),
  /** له تغطية تعمل الآن أو تبدأ لاحقاً، فتظهر له أعلى الشاشة */
  hasCovers: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

/** كلمة السر مطلوبة لمن دخل سابقاً، حتى لا يربط غيره هاتفه بجهاز تُرك مفتوحاً */
export const mfaSetupBody = z.object({ password: z.string().max(128).optional() });
export const mfaSetupSchema = z.object({ secret: z.string(), uri: z.string() });
export type MfaSetup = z.infer<typeof mfaSetupSchema>;
export const recoveryCodesSchema = z.object({ recoveryCodes: z.array(z.string()) });

export const sessionSchema = z.object({
  id: z.uuid(),
  current: z.boolean(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  createdAt: z.string(),
  lastSeenAt: z.string(),
});
export type SessionInfo = z.infer<typeof sessionSchema>;

/** ما جرى على أمان الحساب، يراه صاحبه */
export const securityEventSchema = z.object({
  id: z.number().int(),
  at: z.string(),
  action: z.enum(AUDIT_ACTION_CODES),
  actorName: z.string().nullable(),
  ip: z.string().nullable(),
});
export type SecurityEvent = z.infer<typeof securityEventSchema>;
