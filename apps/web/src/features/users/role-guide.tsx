import {
  onlyReads,
  PERMISSION_LABELS,
  PERMISSIONS,
  type Role,
  roleAccessChanges,
  SCOPE_LABELS,
  type Scope,
  type User,
} from "@dahab/shared";
import { useRef, useState } from "react";
import { Badge, Button, Notice, SelectField } from "@/components/ui";
import { RoleAccess } from "@/features/roles/role-access";
import { formatNumber } from "@/lib/format";
import { markWritten } from "@/lib/unsaved";

/** البحث لا يستبدل دور الموظف ولا يرسل حقلاً إضافياً عند الحفظ. */
export function RoleFinder({ roles, choose }: { roles: Role[]; choose: (role: string) => void }) {
  const panel = useRef<HTMLDetailsElement>(null);
  const [filter, setFilter] = useState("");
  const permissions = PERMISSIONS.filter((p) => roles.some((role) => role.permissions.includes(p)));
  const matches = roles
    .filter((role) => role.permissions.some((p) => p === filter))
    .sort((a, b) => a.permissions.length - b.permissions.length);
  if (!permissions.length) return null;
  return (
    <details ref={panel} className="min-w-0 text-sm sm:col-span-2">
      <summary className="cursor-pointer py-2 font-semibold text-link">
        ابحث عن دور حسب الصلاحية
      </summary>
      <div className="grid gap-2 rounded-control border border-line p-3">
        <div data-instant className="min-w-0">
          <SelectField
            label="الصلاحية المطلوبة"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="">اختر صلاحية من الأدوار المتاحة لك</option>
            {permissions.map((p) => (
              <option key={p} value={p}>
                {PERMISSION_LABELS[p]}
              </option>
            ))}
          </SelectField>
        </div>
        {filter && (
          <>
            <p aria-live="polite" className="text-muted">
              الأدوار المطابقة ({formatNumber(matches.length)}) من الأقل صلاحيات إلى الأكثر
            </p>
            <ul className="max-h-56 divide-y divide-line overflow-y-auto">
              {matches.map((role) => (
                <li key={role.key} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0 wrap-anywhere">
                    <strong>{role.label}</strong>
                    <p className="text-xs text-muted">
                      {formatNumber(role.permissions.length)} صلاحية ·{" "}
                      {role.scopes.map((s) => SCOPE_LABELS[s]).join("، ")}
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    aria-label={`اختيار ${role.label}`}
                    onClick={(event) => {
                      markWritten(event.currentTarget);
                      choose(role.key);
                      if (panel.current) panel.current.open = false;
                      event.currentTarget.form
                        ?.querySelector<HTMLSelectElement>('select[name="role"]')
                        ?.focus();
                    }}
                  >
                    اختيار
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}

export function RoleGuide({
  role,
  roles,
  scope,
  user,
}: {
  role: Role;
  roles: Role[];
  scope: Scope;
  user: User | null;
}) {
  const before = roles.find((r) => r.key === user?.role);
  const changes = before && before.key !== role.key ? roleAccessChanges(before, role) : null;
  return (
    <section
      aria-label="معاينة الوصول"
      className="min-w-0 space-y-2 rounded-control border border-line p-3 text-sm wrap-anywhere sm:col-span-2"
    >
      <div aria-live="polite" className="flex flex-wrap items-center gap-2">
        <strong>{role.label}</strong>
        <Badge tone={scope === "company" ? "warn" : "brand"}>{SCOPE_LABELS[scope]}</Badge>
        <Badge>{role.requiresMfa ? "التحقق بخطوتين إلزامي" : "التحقق بخطوتين اختياري"}</Badge>
        {role.permissions.length > 0 && onlyReads(role) && <Badge tone="good">للاطلاع فقط</Badge>}
      </div>
      {scope === "company" && (
        <Notice tone="warn">تنطبق صلاحيات هذا الموظف على جميع فروع الشركة.</Notice>
      )}
      {user && (user.role !== role.key || user.scope !== scope) && (
        <p className="text-muted">
          قبل التعديل · {user.roleLabel} ·{" "}
          {user.branchName ?? user.regionName ?? SCOPE_LABELS[user.scope]}
        </p>
      )}
      {changes && (
        <details>
          <summary className="cursor-pointer py-1 font-semibold text-link">
            تغيّر الصلاحيات · تضاف {formatNumber(changes.added.permissions.length)} وتسحب{" "}
            {formatNumber(changes.removed.permissions.length)}
          </summary>
          {changes.added.permissions.length > 0 && (
            <p>تضاف · {changes.added.permissions.map((p) => PERMISSION_LABELS[p]).join("، ")}</p>
          )}
          {changes.removed.permissions.length > 0 && (
            <p>تسحب · {changes.removed.permissions.map((p) => PERMISSION_LABELS[p]).join("، ")}</p>
          )}
        </details>
      )}
      <details key={role.key}>
        <summary className="cursor-pointer py-1 font-semibold text-link">
          تفاصيل الصلاحيات ({formatNumber(role.permissions.length)})
        </summary>
        <RoleAccess role={role} roles={roles} />
        <ul className="mt-2 list-inside list-disc space-y-1">
          {role.permissions.map((p) => (
            <li key={p}>{PERMISSION_LABELS[p]}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
