"use client";

import {
  type BranchRoute,
  CARRIED_BY,
  type CarriedBy,
  MOST_ROUTE_COST,
  MOST_TRIP_COST,
  WEEKDAYS,
} from "@dahab/shared";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import { AmountField, CheckGroup, SelectField, TextField } from "@/components/ui";
import { numberOrNull } from "@/lib/form";

const DAYS = WEEKDAYS.map((name, day): [string, string] => [String(day), name]);
type Numbers = Pick<
  BranchRoute,
  | "carriedBy"
  | "haulerName"
  | "costCenter"
  | "costOutskirts"
  | "costTrip"
  | "days"
  | "leavesAt"
  | "hours"
>;

/** من يحمل، وكم يكلّف، ومتى. للمسار الواحد، ولمسارات فرع جديد معاً */
export function RouteFields({
  route,
  days,
  onDays,
  errors,
}: {
  route?: Numbers | undefined;
  days: readonly number[];
  onDays: (days: number[]) => void;
  errors: Record<string, string>;
}) {
  const [carriedBy, setCarriedBy] = useState<CarriedBy>(route?.carriedBy ?? "courier");
  const isOurs = carriedBy === "courier";
  return (
    <>
      <SelectField
        label="من يحملها؟"
        name="carriedBy"
        value={carriedBy}
        onChange={(event) => setCarriedBy(event.target.value as CarriedBy)}
        error={errors.carriedBy}
      >
        <LabelOptions labels={CARRIED_BY} />
      </SelectField>
      {!isOurs && (
        <TextField
          label={carriedBy === "bus" ? "اسم الحافلة أو مكتبها" : "اسم شركة النقل"}
          name="haulerName"
          defaultValue={route?.haulerName ?? ""}
          required
          error={errors.haulerName}
        />
      )}
      <fieldset className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
        <legend className="mb-2 font-semibold">كم تكلّف الشركة؟</legend>
        <AmountField
          label="شحنة المركز (د.ع)"
          name="costCenter"
          min={0}
          max={MOST_ROUTE_COST}
          defaultValue={route?.costCenter ?? ""}
          error={errors.costCenter}
        />
        <AmountField
          label="شحنة الأطراف (د.ع)"
          name="costOutskirts"
          min={0}
          max={MOST_ROUTE_COST}
          defaultValue={route?.costOutskirts ?? ""}
          error={errors.costOutskirts}
        />
        <AmountField
          label="مبلغ ثابت للرحلة (د.ع)"
          name="costTrip"
          min={0}
          max={MOST_TRIP_COST}
          defaultValue={route?.costTrip ?? 0}
          error={errors.costTrip}
        />
      </fieldset>
      <TextField
        label="ساعة الخروج (اختياري)"
        name="leavesAt"
        type="time"
        defaultValue={route?.leavesAt ?? ""}
        error={errors.leavesAt}
      />
      <TextField
        label="ساعات الطريق (اختياري)"
        name="hours"
        type="number"
        inputMode="numeric"
        min={1}
        max={240}
        defaultValue={route?.hours ?? ""}
        hint="منها يُقترح موعد وصول الرحلة"
        error={errors.hours}
      />
      <div className="sm:col-span-2">
        <CheckGroup
          title="أيام الخروج (بلا اختيار: كل يوم)"
          options={DAYS}
          chosen={days.map(String)}
          onChange={(chosen) => onDays(chosen.map(Number))}
          error={errors.days}
        />
      </div>
    </>
  );
}

/** الحقول كما يريدها السيرفر */
export const routeBody = (form: Record<string, string>, days: number[]) => ({
  carriedBy: form.carriedBy,
  haulerName: form.haulerName ?? null,
  costCenter: Number(form.costCenter),
  costOutskirts: Number(form.costOutskirts),
  costTrip: Number(form.costTrip),
  days,
  leavesAt: form.leavesAt || null,
  hours: numberOrNull(form.hours),
});
