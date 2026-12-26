"use client";

import { type PickupPart, pickupTimes, pickupTimeText } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ChooseOption } from "@/components/choices";
import { SelectField } from "@/components/ui";
import { isoDate } from "@/lib/format";
import { workRulesQuery } from "@/lib/work-queries";

/** «2026-12-27 morning» من القائمة */
export function pickupTimeOf(value: string | undefined): { day: string; part: PickupPart } {
  const [day = "", part] = (value ?? "").split(" ");
  return { day, part: part as PickupPart };
}

/** المواعيد التي يعرضها السيرفر نفسها: بلا عطلة الفرع، ولا ما مضى */
export function PickupTimeField({
  branchId,
  error,
}: {
  branchId: number;
  error: string | undefined;
}) {
  const rules = useQuery(workRulesQuery(branchId)).data;
  const times = rules
    ? pickupTimes(new Date(), {
        calendar: { daysOff: rules.daysOff, holidays: rules.holidays.map(({ day }) => day) },
      })
    : [];
  return (
    <SelectField
      key={`${branchId}-${times.length}`}
      label="متى نستلمها؟"
      name="time"
      defaultValue=""
      required
      error={error}
    >
      <ChooseOption />
      {times.map((time) => (
        <option key={`${time.day}${time.part}`} value={`${time.day} ${time.part}`}>
          {pickupTimeText(time, isoDate())}
        </option>
      ))}
    </SelectField>
  );
}
