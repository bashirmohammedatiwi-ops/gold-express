"use client";

import { useQuery } from "@tanstack/react-query";
import { ChooseOption } from "@/components/choices";
import { SelectField } from "@/components/ui";
import { courierRowsQuery } from "@/lib/work-queries";

/** من يعمل اليوم في هذا الفرع. ومن أُسند إليه قبلها يبقى ظاهراً ولو غاب */
export function CourierField({
  branchId,
  defaultValue,
  none,
  error,
}: {
  branchId: number;
  defaultValue: string | null;
  /** اسم اختيار «بلا مندوب» حيث يُقبل. وبدونه لا بد من مندوب */
  none?: string;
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
      required={!none}
      error={error}
    >
      {none ? <option value="">{none}</option> : <ChooseOption />}
      {couriers.map(({ courierId, courierName }) => (
        <option key={courierId} value={courierId}>
          {courierName}
        </option>
      ))}
    </SelectField>
  );
}
