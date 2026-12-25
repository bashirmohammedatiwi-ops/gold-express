"use client";

import { type Role, SCOPE_LABELS, type User } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, ChooseOption, NamedOptions } from "@/components/choices";
import { SelectField } from "@/components/ui";
import { numberOrNull } from "@/lib/form";
import { regionsQuery, stationsQuery, useMe } from "@/lib/queries";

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
  const scopesOf = (role: Role | undefined) =>
    (role?.scopes ?? []).filter(
      (scope) => me.scope === "company" || scope === "branch" || scope === me.scope,
    );
  const [roleKey, setRoleKey] = useState(user?.role ?? "");
  const role = roles.find((r) => r.key === roleKey);
  const scopes = scopesOf(role);
  const [chosenScope, setScope] = useState<string>(user?.scope ?? "");
  const scope = scopes.find((s) => s === chosenScope) ?? scopes[0];

  return (
    <>
      <div className="sm:col-span-2">
        <SelectField
          label="الدور"
          name="role"
          value={roleKey}
          onChange={(event) => setRoleKey(event.target.value)}
          required
          error={errorOf("role")}
          hint={role?.hint}
        >
          <ChooseOption />
          {roles.map((r) => (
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
      {scope === "region" && <RegionField user={user} error={errorOf("regionId")} />}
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
  return (
    <SelectField
      key={regions.length}
      label="الإقليم"
      name="regionId"
      defaultValue={user?.regionId ?? ""}
      required
      error={error}
    >
      <ChooseOption />
      <NamedOptions items={regions} />
    </SelectField>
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
  const stations = (useQuery(stationsQuery).data ?? []).filter(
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
      {stations.length > 0 && (
        <SelectField
          key={branchId}
          label="المحطة (اختياري)"
          name="stationId"
          defaultValue={user?.stationId ?? ""}
          error={errorOf("stationId")}
        >
          <option value="">مقر الفرع</option>
          <NamedOptions items={stations} />
        </SelectField>
      )}
    </>
  );
}
