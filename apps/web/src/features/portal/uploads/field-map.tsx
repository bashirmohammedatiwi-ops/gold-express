"use client";

import { UPLOAD_FIELD_CODES, UPLOAD_FIELDS, type UploadField } from "@dahab/shared";
import { SelectField } from "@/components/ui";

export type FieldMap = Partial<Record<UploadField, string>>;

/** ما لم يُختر له مكان وهو لازم */
export const missingIn = (chosen: FieldMap, needed: readonly UploadField[]): UploadField[] =>
  needed.filter((field) => chosen[field] === undefined);

/**
 * أين كل حقل عندنا في ملفه أو في طلبات نظامه. اللازم الذي لم نعرفه أولاً.
 * المكان الواحد لحقل واحد، فاختياره هنا يخرجه من غيره.
 */
export function FieldsMap({
  places,
  chosen,
  needed,
  none,
  disabled,
  onChange,
}: {
  /** ما يختار منه: قيمته، وما يراه */
  places: readonly [value: string, label: string][];
  chosen: FieldMap;
  needed: readonly UploadField[];
  /** «ليس في الملف» */
  none: string;
  disabled: boolean;
  onChange: (chosen: FieldMap) => void;
}) {
  const choose = (field: UploadField, place: string) =>
    onChange(
      Object.fromEntries([
        ...Object.entries(chosen).filter(([other, at]) => other !== field && at !== place),
        ...(place === "" ? [] : [[field, place]]),
      ]),
    );
  const missing = missingIn(chosen, needed);
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {UPLOAD_FIELD_CODES.toSorted(
        (a, b) => Number(missing.includes(b)) - Number(missing.includes(a)),
      ).map((field) => (
        <SelectField
          key={field}
          label={UPLOAD_FIELDS[field]}
          value={chosen[field] ?? ""}
          disabled={disabled}
          error={missing.includes(field) ? "لازم. اختر مكانه" : undefined}
          onChange={(event) => choose(field, event.target.value)}
        >
          <option value="">{needed.includes(field) ? "اختر" : none}</option>
          {places.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectField>
      ))}
    </div>
  );
}
