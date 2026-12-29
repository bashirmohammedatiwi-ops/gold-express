import {
  can,
  canGrantRole,
  PERMISSION_LABELS,
  type Role,
  roleAccessChanges,
  SCOPE_LABELS,
} from "@dahab/shared";
import { useState } from "react";
import { Panel, PanelTitle, SelectField } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** منح ممكنة ضمن أحد نطاقات الدور. المنح المحفوظة وحدها لا تكفي،
 * والإدارة العامة تمنح الأدوار حتى لو كانت قائمة منحها فارغة. */
function access(role: Role, roles: Role[]) {
  const reachable = (target: Role) =>
    role.scopes.some(
      (scope) =>
        scope === "company" ||
        target.scopes.includes(scope) ||
        (scope === "region" && target.scopes.includes("branch")),
    );
  const grants = can(role, "users.write")
    ? roles
        .filter((target) => canGrantRole(role, target.key) && reachable(target))
        .map((target) => target.key)
    : [];
  return { permissions: role.permissions, scopes: role.scopes, grants };
}

export function RoleComparison({ initial, roles }: { initial: Role; roles: Role[] }) {
  const [first, setFirst] = useState(initial.key);
  const [second, setSecond] = useState("");
  const left = roles.find((role) => role.key === first);
  const right = roles.find((role) => role.key === second);
  const options = (except: string) => (
    <>
      <option value="">اختر دورًا</option>
      {roles.map((role) => (
        <option key={role.key} value={role.key} disabled={role.key === except}>
          {role.label}
        </option>
      ))}
    </>
  );
  return (
    <Panel>
      <PanelTitle>مقارنة الصلاحيات</PanelTitle>
      <div className="grid gap-4 px-4 pb-5">
        <p className="text-muted">
          تظهر الفروق بين الإعدادات الحالية للدورين فقط. لا تتغير أي صلاحية هنا.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField
            label="الدور الأول"
            value={first}
            onChange={(event) => setFirst(event.target.value)}
          >
            {options(second)}
          </SelectField>
          <SelectField
            label="الدور الثاني"
            value={second}
            onChange={(event) => setSecond(event.target.value)}
          >
            {options(first)}
          </SelectField>
        </div>
        {left && right && <ComparisonRows first={left} second={right} roles={roles} />}
      </div>
    </Panel>
  );
}

function ComparisonRows({ first, second, roles }: { first: Role; second: Role; roles: Role[] }) {
  const { removed, added } = roleAccessChanges(access(first, roles), access(second, roles));
  const grantLabel = (key: string) => roles.find((role) => role.key === key)?.label ?? key;
  const values = (role: Role, diff: typeof added) => ({
    "نطاقات العمل": diff.scopes.map((scope) => SCOPE_LABELS[scope]),
    "الأدوار التي يمكن منحها": diff.grants.map(grantLabel),
    "التحقق بخطوتين":
      first.requiresMfa === second.requiresMfa ? [] : [role.requiresMfa ? "إلزامي" : "اختياري"],
    الصلاحيات: diff.permissions.map((permission) => PERMISSION_LABELS[permission]),
  });
  const a = values(first, removed);
  const b = values(second, added);
  const groups = (Object.keys(a) as (keyof typeof a)[]).filter(
    (key) => a[key].length || b[key].length,
  );
  if (!groups.length)
    return <p role="status">الدوران متطابقان في الصلاحيات والنطاقات والمنح والتحقق بخطوتين.</p>;
  return (
    <div className="min-w-0 space-y-3">
      <table className="w-full table-fixed text-start wrap-anywhere" aria-label="فروق الدورين">
        <thead className="bg-brand-tint text-link">
          <tr>
            {[first, second].map((role) => (
              <th key={role.key} scope="col" className="px-2 py-3 text-start">
                {role.label} فقط
              </th>
            ))}
          </tr>
        </thead>
        {groups.map((key) => (
          <tbody key={key}>
            <tr>
              <th scope="rowgroup" colSpan={2} className="bg-sand px-2 py-2 text-start">
                {key}
              </th>
            </tr>
            <tr>
              <Difference items={a[key]} />
              <Difference items={b[key]} />
            </tr>
          </tbody>
        ))}
      </table>
      <p className="text-xs text-muted">
        المنح محسوبة ضمن نطاقات العمل المتاحة لكل دور. يبقى المنح الفعلي مقيدًا بنطاق الموظف.
      </p>
    </div>
  );
}

function Difference({ items }: { items: string[] }) {
  return (
    <td className="border-line px-2 py-3 align-top last:border-s">
      {items.length ? (
        <ul className="space-y-1.5" aria-label={`العدد ${formatNumber(items.length)}`}>
          {items.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
      ) : (
        <span className="text-muted">لا يوجد</span>
      )}
    </td>
  );
}
