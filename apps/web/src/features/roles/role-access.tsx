import {
  can,
  onlyEnters,
  onlyReads,
  PERMISSION_LABELS,
  type Role,
  type RoleInput,
  roleAccessChanges,
  SCOPE_LABELS,
  SYSTEM_PERMISSION,
} from "@dahab/shared";
import { Notice } from "@/components/ui";

const names = (keys: string[], roles: Role[]) =>
  keys.map((key) => roles.find((role) => role.key === key)?.label ?? key).join("، ");

export function RoleAccess({ role, roles }: { role: RoleInput; roles: Role[] }) {
  const grants = can(role, SYSTEM_PERMISSION) ? "كل الأدوار" : names(role.grants, roles);
  const reads = onlyReads(role);
  const amounts = [
    can(role, "shipments.read") && "مبالغ الشحنات",
    can(role, "dashboard.use") && !onlyEnters(role) && "أرقام التحصيل في الرئيسية",
  ].filter(Boolean);
  const warn = !can(role, "money.read") && amounts.length > 0;
  if (!warn && !reads && !can(role, "users.write") && !role.grants.length) return null;
  return (
    <div className="space-y-2">
      {role.permissions.length > 0 && reads && (
        <p className="font-semibold">للاطلاع فقط · لا يغيّر بيانات العمل</p>
      )}
      {can(role, "users.write") && (
        <p className="wrap-anywhere">الأدوار المحددة للمنح ضمن نطاقه · {grants || "لا يوجد"}</p>
      )}
      {!can(role, "users.write") && role.grants.length > 0 && (
        <Notice tone="warn">منح محفوظة تتفعّل عند السماح بإدارة الموظفين · {grants}</Notice>
      )}
      {warn && (
        <Notice tone="warn">
          قد تظهر {amounts.join(" و")} حتى دون صلاحية «{PERMISSION_LABELS["money.read"]}».
        </Notice>
      )}
    </div>
  );
}

export function RoleChanges({
  role,
  draft,
  roles,
}: {
  role: Role;
  draft: RoleInput;
  roles: Role[];
}) {
  const { added, removed } = roleAccessChanges(role, draft);
  const lines = [
    ["صلاحيات جديدة", added.permissions.map((p) => PERMISSION_LABELS[p]).join("، ")],
    ["صلاحيات مسحوبة", removed.permissions.map((p) => PERMISSION_LABELS[p]).join("، ")],
    ["نطاقات جديدة", added.scopes.map((scope) => SCOPE_LABELS[scope]).join("، ")],
    ["نطاقات محذوفة", removed.scopes.map((scope) => SCOPE_LABELS[scope]).join("، ")],
    ["منح مضافة", names(added.grants, roles)],
    ["منح محذوفة", names(removed.grants, roles)],
    [
      "التحقق بخطوتين",
      role.requiresMfa === draft.requiresMfa
        ? ""
        : draft.requiresMfa
          ? "سيصبح إلزاميًا"
          : "سيصبح اختياريًا",
    ],
  ].filter(([, value]) => value);
  if (!lines.length) return null;
  return (
    <div className="grid gap-2 wrap-anywhere" aria-live="polite">
      <h3>ما سيتغير عند الحفظ</h3>
      {lines.map(([label, value]) => (
        <p key={label}>
          <strong>{label}</strong> · {value}
        </p>
      ))}
    </div>
  );
}
