"use client";

import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchField, ChooseOption } from "@/components/choices";
import { FormError, SelectField } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";

/** مندوبو فرعه. ومن يرى أكثر من فرع يختار الفرع أولاً */
export function CourierChoice({
  branchId: known,
  value,
  onChange,
}: {
  /** الشاشة على فرع بعينه */
  branchId?: number;
  value: string;
  onChange: (id: string) => void;
}) {
  const me = useMe();
  const [branch, setBranch] = useState("");
  const fixed = known ?? me.branchId;
  const branchId = fixed ?? Number(branch);
  const couriers = useQuery({ ...courierRowsQuery(branchId), enabled: branchId > 0 });
  const working = couriers.data?.filter(({ isActive, onLeave }) => isActive && !onLeave) ?? [];
  return (
    <>
      {fixed === null && (
        <BranchField
          value={branch}
          onChange={(event) => {
            setBranch(event.target.value);
            onChange("");
          }}
        />
      )}
      {branchId > 0 && (
        <SelectField
          label="المندوب"
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
          error={undefined}
        >
          <ChooseOption />
          {working.map(({ courierId, courierName, held, mustReturn, planned, load }) => (
            <option key={courierId} value={courierId}>
              {courierName}، عليه {formatNumber(held - mustReturn + planned)} من{" "}
              {formatNumber(load)}
            </option>
          ))}
        </SelectField>
      )}
      <FormError error={couriers.error} />
      {couriers.data && working.length === 0 && (
        <p className="text-muted">لا يعمل في هذا الفرع مندوب اليوم.</p>
      )}
    </>
  );
}
