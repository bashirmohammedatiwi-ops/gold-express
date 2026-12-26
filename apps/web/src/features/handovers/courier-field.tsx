"use client";

import { useQuery } from "@tanstack/react-query";
import { ChooseOption } from "@/components/choices";
import { SelectField } from "@/components/ui";
import { courierRowsQuery } from "@/lib/work-queries";

/** من يعمل اليوم في هذا الفرع. ومن أُسند إليه قبلها يبقى ظاهراً ولو غاب */
export function CourierField({
  branchId,
  defaultValue,
  error,
}: {
  branchId: number;
  defaultValue: string | null;
  error: string | undefined;
}) {
  const couriers = (useQuery(courierRowsQuery(branchId)).data ?? []).filter(
    ({ courierId, isActive, onLeave }) => courierId === defaultValue || (isActive && !onLeave),
  );
  return (
    <SelectField
      // القائمة تصل بعد رسم النموذج، فنعيد الرسم حتى يثبت الاختيار
      key={couriers.length}
      label="المندوب"
      name="courierId"
      defaultValue={defaultValue ?? ""}
      required
      error={error}
    >
      <ChooseOption />
      {couriers.map(({ courierId, courierName }) => (
        <option key={courierId} value={courierId}>
          {courierName}
        </option>
      ))}
    </SelectField>
  );
}
