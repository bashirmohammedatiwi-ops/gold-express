"use client";

import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { Button, FormError, SelectField } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { branchesQuery, useMe } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";

/** لا نطلب دليل الفروع لموظف الفرع ولا نستعمل اختياراً اختفى من الدليل. */
export function useCourierOptions(enabled: boolean, scope: string) {
  const me = useMe();
  const [branch, setBranch] = useState("");
  const multi = me.branchId === null;
  const allowed =
    !multi ||
    (can(me, "branches.read") &&
      me.scope !== "branch" &&
      (me.scope !== "region" || me.regionId !== null));
  const branches = useQuery({
    ...branchesQuery,
    queryKey: ["bulk-branches", scope],
    enabled: enabled && multi && allowed,
    retry: false,
  });
  const choices =
    branches.data?.filter((row) => me.scope !== "region" || row.regionId === me.regionId) ?? [];
  const branchId =
    me.branchId ??
    (!branches.isError && choices.some((row) => String(row.id) === branch) ? Number(branch) : 0);
  const couriers = useQuery({
    ...courierRowsQuery(branchId),
    queryKey: ["bulk-couriers", scope, branchId],
    enabled: enabled && allowed && branchId > 0,
    retry: false,
  });
  const working = couriers.data?.filter((row) => row.isActive && !row.onLeave) ?? [];
  const failed = multi && branches.isError ? branches : couriers.isError ? couriers : null;
  const loading = (multi && branches.isPending) || (branchId > 0 && couriers.isPending);
  const valid = (id: string) =>
    allowed && branchId > 0 && !failed && !loading && working.some((row) => row.courierId === id);
  return { allowed, branch, setBranch, multi, choices, branchId, working, loading, failed, valid };
}

export function CourierChoice({
  options,
  value,
  onChange,
}: {
  options: ReturnType<typeof useCourierOptions>;
  value: string;
  onChange: (id: string) => void;
}) {
  const { allowed, branch, setBranch, multi, choices, branchId, working, loading, failed, valid } =
    options;
  if (!allowed) return <p role="alert">تحتاج صلاحية قراءة الفروع لاختيار فرع المندوب.</p>;
  return (
    <>
      {multi && (
        <SelectField
          label="الفرع"
          name="branchId"
          required
          value={branchId ? branch : ""}
          onChange={(event) => {
            setBranch(event.target.value);
            onChange("");
          }}
        >
          <ChooseOption />
          <NamedOptions items={choices} />
        </SelectField>
      )}
      {failed ? (
        <>
          <FormError error={failed.error} />
          <Button variant="secondary" onClick={() => void failed.refetch()}>
            إعادة تحميل الخيارات
          </Button>
        </>
      ) : loading ? (
        <p role="status">نجلب الخيارات…</p>
      ) : branchId > 0 ? (
        working.length ? (
          <SelectField
            label="المندوب"
            required
            value={valid(value) ? value : ""}
            onChange={(event) => onChange(event.target.value)}
            error={value && !valid(value) ? "لم يعد المندوب متاحاً. اختر غيره" : undefined}
          >
            <ChooseOption />
            {working.map(({ courierId, courierName, held, mustReturn, planned, load }) => (
              <option key={courierId} value={courierId}>
                {courierName}، عليه {formatNumber(held - mustReturn + planned)} من{" "}
                {formatNumber(load)}
              </option>
            ))}
          </SelectField>
        ) : (
          <p className="text-muted">لا يعمل في هذا الفرع مندوب اليوم.</p>
        )
      ) : !choices.length ? (
        <p>لا توجد فروع متاحة.</p>
      ) : branch ? (
        <p role="alert">اختر فرعاً متاحاً.</p>
      ) : null}
    </>
  );
}
