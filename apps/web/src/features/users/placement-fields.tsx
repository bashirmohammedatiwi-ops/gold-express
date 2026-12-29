"use client";

import { can, type Role, SCOPE_LABELS, SYSTEM_PERMISSION, type User } from "@dahab/shared";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import { Notice, SelectField } from "@/components/ui";
import { numberOrNull } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { RoleFinder, RoleGuide } from "./role-guide";
import { WorkLocation } from "./work-location";

/** الدور، ثم أين يعمل. تظهر الخيارات التي يستطيع المستخدم منحها فقط، والسيرفر يعيد الفحص */
export function PlacementFields({
  user,
  roles,
  defaultBranchId,
  errorOf,
}: {
  user: User | null;
  roles: Role[];
  defaultBranchId: string;
  errorOf: (name: string) => string | undefined;
}) {
  const me = useMe();
  // أضيق نطاق ممكن أولاً، مع الحفاظ على النطاق الفعلي عند تعديل الموظف.
  const needsMfa = user?.requiresMfa && !can(me, SYSTEM_PERMISSION);
  const available = roles
    .filter((role) => role.grantable && (!needsMfa || role.requiresMfa))
    .map((role) => ({
      ...role,
      scopes: (["branch", "region", "company"] as const).filter(
        (scope) =>
          role.scopes.includes(scope) &&
          (me.scope === "company" || scope === "branch" || scope === me.scope),
      ),
    }))
    .filter((role) => role.scopes.length > 0);
  const [roleKey, setRoleKey] = useState(user?.role ?? "");
  const role = available.find((r) => r.key === roleKey);
  const scopes = role?.scopes ?? [];
  const [chosenScope, setScope] = useState<string>(user?.scope ?? "");
  const scope = scopes.find((s) => s === chosenScope) ?? scopes[0];

  function choose(key: string) {
    if (key !== roleKey) {
      setRoleKey(key);
      setScope(key === user?.role ? user.scope : "");
    }
  }

  return (
    <>
      {available.length === 0 && (
        <div className="sm:col-span-2">
          <Notice tone="warn">لا توجد أدوار تناسب نطاق عملك.</Notice>
        </div>
      )}
      {needsMfa && (
        <p className="text-sm text-muted sm:col-span-2">
          نقل هذا الموظف إلى دور لا يتطلب التحقق بخطوتين بيد الإدارة العامة.
        </p>
      )}
      <RoleFinder roles={available} choose={choose} />
      <div className="sm:col-span-2">
        <SelectField
          label="الدور"
          name="role"
          value={role?.key ?? ""}
          onChange={(event) => choose(event.target.value)}
          required
          error={errorOf("role")}
          hint={role?.hint}
        >
          <ChooseOption />
          {available.map((r) => (
            <option key={r.key} value={r.key}>
              {r.label}
            </option>
          ))}
        </SelectField>
      </div>
      {scopes.length > 1 ? (
        <SelectField
          label="النطاق"
          name="scope"
          value={scope}
          onChange={(event) => setScope(event.target.value)}
          error={errorOf("scope")}
        >
          {scopes.map((s) => (
            <option key={s} value={s}>
              {SCOPE_LABELS[s]}
            </option>
          ))}
        </SelectField>
      ) : (
        <input type="hidden" name="scope" value={scope ?? ""} />
      )}
      {role && scope && (
        <>
          <WorkLocation
            key={scope === "region" ? role.key : scope}
            scope={scope}
            role={role}
            user={user}
            defaultBranchId={defaultBranchId}
            errorOf={errorOf}
          />
          <RoleGuide role={role} roles={roles} scope={scope} user={user} />
        </>
      )}
    </>
  );
}

/** الحقول المخفية لا تصل من النموذج، فتصير null */
export const placementOf = ({
  role,
  scope,
  regionId,
  branchId,
  stationId,
}: Record<string, string>) => ({
  role,
  scope,
  regionId: numberOrNull(regionId),
  branchId: numberOrNull(branchId),
  stationId: numberOrNull(stationId),
});
