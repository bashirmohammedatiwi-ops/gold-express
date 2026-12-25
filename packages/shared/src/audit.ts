export const AUDIT_ACTIONS = {
  "auth.login": "دخل إلى النظام",
  "auth.login_failed": "محاولة دخول فاشلة",
  "auth.locked": "أُوقف الدخول مؤقتاً بعد محاولات كثيرة",
  "auth.logout": "خرج من النظام",
  "auth.password_changed": "غيّر كلمة السر",
  "auth.mfa_enabled": "فعّل التحقق بخطوتين",
  "auth.recovery_code_used": "دخل برمز احتياطي",
  "auth.session_revoked": "أنهى جلسة من جهاز آخر",
  "region.created": "أضاف إقليماً",
  "region.updated": "عدّل إقليماً",
  "branch.created": "أضاف فرعاً",
  "branch.updated": "عدّل فرعاً",
  "user.created": "أضاف مستخدماً",
  "user.updated": "عدّل مستخدماً",
  "user.moved_out": "نقل مستخدماً من هذا الفرع",
  "user.password_reset": "أصدر كلمة سر مؤقتة",
  "user.mfa_reset": "أعاد ضبط التحقق بخطوتين",
} as const;
export type AuditAction = keyof typeof AUDIT_ACTIONS;
export const AUDIT_ACTION_CODES = Object.keys(AUDIT_ACTIONS) as [AuditAction, ...AuditAction[]];

export const AUDIT_FIELD_LABELS: Record<string, string> = {
  name: "الاسم",
  code: "الرمز",
  governorate: "المحافظة",
  region: "الإقليم",
  branch: "الفرع",
  phone: "الهاتف",
  address: "العنوان",
  isActive: "الحالة",
  fullName: "الاسم",
  role: "الدور",
  scope: "النطاق",
};
