/** شكل الطلبات والردود، مشترك بين السيرفر والواجهة */
import { z } from "zod";
import { ROLE_SCOPES, ROLES, SCOPES, STATION_KINDS } from "./access.ts";
import { AUDIT_ACTION_CODES } from "./audit.ts";
import { GOVERNORATE_CODES } from "./governorates.ts";
import { normalizeIraqiMobile, toLatinDigits } from "./phone.ts";

export const text = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, min === 1 ? "هذا الحقل مطلوب" : `أقل طول ${min} أحرف`)
    .max(max, `أقصى طول ${max} حرفاً`);

export const phoneSchema = z.string().transform((value, ctx) => {
  const phone = normalizeIraqiMobile(value);
  if (phone) return phone;
  ctx.addIssue({ code: "custom", message: "رقم الموبايل غير صحيح، مثال: 07701234567" });
  return z.NEVER;
});

/** هاتف اختياري يقبل الأرضي أيضاً */
const contactPhone = z
  .string()
  .trim()
  .transform((v) => toLatinDigits(v).replace(/[\s\-()]/g, ""))
  .refine((v) => v === "" || /^\+?\d{6,15}$/.test(v), "رقم الهاتف غير صحيح")
  .transform((v) => (v === "" ? null : v))
  .nullable();

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `أقصى طول ${max} حرفاً`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

export const id = z.number().int().positive();
export const idParam = z.object({ id: z.coerce.number().int().positive() });
export const uuidParam = z.object({ id: z.uuid() });

export const PASSWORD_MIN = 10;
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `كلمة السر ${PASSWORD_MIN} أحرف على الأقل`)
  .max(128, "كلمة السر طويلة جداً");

// ─── الدخول ───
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

/** mfa: ينتظر رمز التحقق · change_password: كلمة سر مؤقتة · setup_mfa: التحقق إلزامي ولم يُفعّل بعد */
export const STAGES = ["mfa", "change_password", "setup_mfa", "ready"] as const;
export type Stage = (typeof STAGES)[number];

export const meSchema = z.object({
  stage: z.enum(STAGES),
  user: z.object({
    id: z.uuid(),
    fullName: z.string(),
    phone: z.string(),
    role: z.enum(ROLES),
    scope: z.enum(SCOPES),
    regionId: id.nullable(),
    regionName: z.string().nullable(),
    branchId: id.nullable(),
    branchName: z.string().nullable(),
    mfaEnabled: z.boolean(),
  }),
});
export type Me = z.infer<typeof meSchema>;

export const mfaSetupSchema = z.object({ secret: z.string(), uri: z.string() });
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

// ─── الأقاليم والفروع ───
export const regionCreateBody = z.object({ name: text(80, 2) });
export const regionUpdateBody = regionCreateBody.extend({ isActive: z.boolean() }).partial();
export const regionSchema = z.object({
  id,
  name: z.string(),
  isActive: z.boolean(),
  branchCount: z.number().int(),
});
export type Region = z.infer<typeof regionSchema>;

export const branchCreateBody = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "من 2 إلى 6 أحرف إنكليزية أو أرقام، مثال: NJF"),
  name: text(120, 2),
  governorate: z.enum(GOVERNORATE_CODES, "اختر المحافظة"),
  regionId: id.nullable(),
  phone: contactPhone,
  address: optionalText(300),
});
export const branchUpdateBody = branchCreateBody.extend({ isActive: z.boolean() }).partial();
export type BranchInput = z.input<typeof branchCreateBody>;

export const branchSchema = z.object({
  id,
  code: z.string(),
  name: z.string(),
  governorate: z.enum(GOVERNORATE_CODES),
  regionId: id.nullable(),
  regionName: z.string().nullable(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  isActive: z.boolean(),
  managerName: z.string().nullable(),
  staffCount: z.number().int(),
});
export type Branch = z.infer<typeof branchSchema>;

// ─── المحطات ───
export const stationCreateBody = z.object({
  branchId: id,
  name: text(120, 2),
  kind: z.enum(STATION_KINDS, "اختر النوع"),
  address: optionalText(300),
});
/** المحطة لا تنتقل بين الفروع، لأن موظفيها وشحناتها مرتبطون بفرعها */
export const stationUpdateBody = stationCreateBody
  .omit({ branchId: true })
  .extend({ isActive: z.boolean() })
  .partial();
export const stationSchema = z.object({
  id,
  branchId: id,
  branchName: z.string(),
  name: z.string(),
  kind: z.enum(STATION_KINDS),
  address: z.string().nullable(),
  isActive: z.boolean(),
  staffCount: z.number().int(),
  /** الشحنات الموجودة فيها الآن */
  shipmentCount: z.number().int(),
});
export type Station = z.infer<typeof stationSchema>;

// ─── المستخدمون ───
const placementFields = {
  role: z.enum(ROLES, "اختر الدور"),
  scope: z.enum(SCOPES, "اختر النطاق"),
  regionId: id.nullable(),
  branchId: id.nullable(),
  /** اختياري: يربط موظف المخزن بمحطة داخل فرعه */
  stationId: id.nullable().default(null),
};

function checkPlacement(
  value: z.output<z.ZodObject<typeof placementFields>>,
  ctx: z.RefinementCtx,
): void {
  if (!ROLE_SCOPES[value.role].includes(value.scope)) {
    ctx.addIssue({ code: "custom", path: ["scope"], message: "هذا النطاق لا يناسب الدور" });
  }
  if ((value.scope === "region") !== (value.regionId !== null)) {
    ctx.addIssue({ code: "custom", path: ["regionId"], message: "اختر الإقليم" });
  }
  if ((value.scope === "branch") !== (value.branchId !== null)) {
    ctx.addIssue({ code: "custom", path: ["branchId"], message: "اختر الفرع" });
  }
  if (value.stationId !== null && value.branchId === null) {
    ctx.addIssue({ code: "custom", path: ["stationId"], message: "المحطة لموظفي الفروع فقط" });
  }
}

export const placementSchema = z.object(placementFields).superRefine(checkPlacement);

export const userCreateBody = z
  .object({ fullName: text(120, 3), phone: phoneSchema, ...placementFields })
  .superRefine(checkPlacement);
export type UserInput = z.input<typeof userCreateBody>;

/** الدور والنطاق يتغيران معاً دائماً، فلا يبقى مستخدم بنطاق لا يناسب دوره */
export const userUpdateBody = z
  .object({
    fullName: text(120, 3),
    phone: phoneSchema,
    isActive: z.boolean(),
    placement: placementSchema,
  })
  .partial();

export const userSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  role: z.enum(ROLES),
  scope: z.enum(SCOPES),
  regionId: id.nullable(),
  regionName: z.string().nullable(),
  branchId: id.nullable(),
  branchName: z.string().nullable(),
  stationId: id.nullable(),
  stationName: z.string().nullable(),
  isActive: z.boolean(),
  mfaEnabled: z.boolean(),
  mustChangePassword: z.boolean(),
  lastLoginAt: z.string().nullable(),
  createdAt: z.string(),
  /** هل يستطيع المستخدم الحالي تعديل هذا الحساب؟ */
  manageable: z.boolean(),
});
export type User = z.infer<typeof userSchema>;

export const userListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  role: z.enum(ROLES).optional(),
  branchId: z.coerce.number().int().positive().optional(),
  status: z.enum(["active", "inactive"]).optional(),
  cursor: z.uuid().optional(),
});
export const userListSchema = z.object({
  items: z.array(userSchema),
  nextCursor: z.string().nullable(),
});
export type UserList = z.infer<typeof userListSchema>;

export const userWithPasswordSchema = z.object({
  user: userSchema,
  /** تظهر مرة واحدة فقط ولا تُحفظ */
  temporaryPassword: z.string(),
});
export type UserWithPassword = z.infer<typeof userWithPasswordSchema>;

export const overviewQuery = z.object({
  branchId: z.coerce.number().int().positive().optional(),
});

// ─── سجل التغييرات ───
export const auditListQuery = z.object({
  group: z
    .enum(["auth", "branch", "region", "user", "merchant", "area", "price", "shipment", "station"])
    .optional(),
  branchId: z.coerce.number().int().positive().optional(),
  userId: z.uuid().optional(),
  cursor: z.coerce.number().int().positive().optional(),
});
export const auditEntrySchema = z.object({
  id: z.number().int(),
  at: z.string(),
  action: z.enum(AUDIT_ACTION_CODES),
  actorName: z.string().nullable(),
  entityLabel: z.string().nullable(),
  branchName: z.string().nullable(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  ip: z.string().nullable(),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;
export const auditListSchema = z.object({
  items: z.array(auditEntrySchema),
  nextCursor: z.number().int().nullable(),
});
export type AuditList = z.infer<typeof auditListSchema>;

// ─── الرئيسية ───
const dayFlow = z.object({
  created: z.number().int(),
  outForDelivery: z.number().int(),
  delivered: z.number().int(),
  failed: z.number().int(),
  returned: z.number().int(),
  /** المبلغ المقبوض من الزبائن */
  collected: z.number().int(),
});
export type DayFlow = z.infer<typeof dayFlow>;

/** «الآن»: أين تقف الشحنات المفتوحة */
const standing = z.object({
  fresh: z.number().int(),
  pickedUp: z.number().int(),
  atWarehouse: z.number().int(),
  inTransit: z.number().int(),
  outForDelivery: z.number().int(),
  /** مفتوحة وبلا حركة أكثر من LATE_HOURS */
  late: z.number().int(),
  needsArea: z.number().int(),
});
export type Standing = z.infer<typeof standing>;

export const LATE_HOURS = 24;

export const overviewSchema = z.object({
  today: dayFlow,
  yesterday: dayFlow,
  now: standing,
  /** مرتبة حسب المشكلة: الأكثر تأخراً أولاً */
  branches: z.array(
    z.object({
      id,
      code: z.string(),
      name: z.string(),
      regionId: id.nullable(),
      managerName: z.string().nullable(),
      now: standing,
      deliveredToday: z.number().int(),
      failedToday: z.number().int(),
      collectedToday: z.number().int(),
    }),
  ),
  people: z.object({
    active: z.number().int(),
    couriers: z.number().int(),
    withoutMfa: z.number().int(),
    neverSignedIn: z.number().int(),
  }),
});
export type Overview = z.infer<typeof overviewSchema>;

/** مندوبو فرع واحد اليوم */
export const branchCourierSchema = z.object({
  id: z.uuid(),
  fullName: z.string(),
  phone: z.string(),
  /** بعهدته الآن */
  holding: z.number().int(),
  deliveredToday: z.number().int(),
  collectedToday: z.number().int(),
});
export type BranchCourier = z.infer<typeof branchCourierSchema>;

export const errorSchema = z.object({
  code: z.string(),
  message: z.string(),
  fields: z.record(z.string(), z.string()).optional(),
});
export type ApiError = z.infer<typeof errorSchema>;
