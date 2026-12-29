"use client";

import { can, type Role, SCOPE_LABELS, SYSTEM_PERMISSION, type User } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, ChooseOption, NamedOptions } from "@/components/choices";
import { Notice, SelectField } from "@/components/ui";
import { numberOrNull } from "@/lib/form";
import { regionsQuery, stationsQuery, useMe } from "@/lib/queries";
import { RoleFinder, RoleGuide } from "./role-guide";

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
      {role && scope && <RoleGuide role={role} roles={roles} scope={scope} user={user} />}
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
      {scope === "region" && (
        <RegionField user={roleKey === user?.role ? user : null} error={errorOf("regionId")} />
      )}
      {scope === "branch" && (
        <BranchAndStation user={user} defaultBranchId={defaultBranchId} errorOf={errorOf} />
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

function RegionField({ user, error }: { user: User | null; error: string | undefined }) {
  const regions = useQuery(regionsQuery).data ?? [];
  const active = regions.filter((region) => region.isActive);
  const stopped = regions.find((region) => region.id === user?.regionId && !region.isActive);
  return (
    <div className="min-w-0">
      {stopped && <input type="hidden" name="stoppedRegion" value={stopped.id} />}
      <SelectField
        key={`${regions.length}-${stopped?.id ?? "active"}`}
        label="الإقليم"
        name="regionId"
        defaultValue={user?.regionId ?? ""}
        required
        error={error}
        hint={stopped ? "الإقليم الحالي متوقف. اختر إقليمًا فعالًا عند نقل الموظف." : undefined}
      >
        <ChooseOption />
        {stopped && <option value={stopped.id}>{stopped.name} (متوقف حاليًا)</option>}
        <NamedOptions items={active} />
      </SelectField>
    </div>
  );
}

function BranchAndStation({
  user,
  defaultBranchId,
  errorOf,
}: {
  user: User | null;
  defaultBranchId: string;
  errorOf: (name: string) => string | undefined;
}) {
  const me = useMe();
  const [branchId, setBranchId] = useState(
    String(user?.branchId ?? me.branchId ?? defaultBranchId),
  );
  const stationQuery = useQuery(stationsQuery);
  const keepStation = String(user?.branchId) === branchId ? user?.stationId : null;
  const stations = (stationQuery.data ?? []).filter(
    (station) =>
      String(station.branchId) === branchId && (station.isActive || station.id === user?.stationId),
  );
  return (
    <>
      <BranchField
        value={branchId}
        onChange={(event) => setBranchId(event.target.value)}
        error={errorOf("branchId")}
      />
      {keepStation && !stations.some((station) => station.id === keepStation) ? (
        <div>
          <input type="hidden" name="stationId" value={keepStation} />
          <p className="text-sm text-muted">
            المحطة الحالية · {user?.stationName}. يبقى الارتباط بها محفوظًا.
          </p>
        </div>
      ) : (
        stations.length > 0 && (
          <SelectField
            key={branchId}
            label="المحطة (اختياري)"
            name="stationId"
            defaultValue={keepStation ?? ""}
            error={errorOf("stationId")}
          >
            <option value="">مقر الفرع</option>
            <NamedOptions items={stations} />
          </SelectField>
        )
      )}
    </>
  );
}
