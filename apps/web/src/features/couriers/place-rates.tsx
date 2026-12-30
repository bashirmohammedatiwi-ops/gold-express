"use client";

import { type CourierRate, GOVERNORATES, type Governorate, MOST_PAY } from "@dahab/shared";
import { Plus, X } from "lucide-react";
import { LabelOptions } from "@/components/choices";
import { Button, SelectField, TextField } from "@/components/ui";

/** سطر كما يُكتب. الفارغ يعني الكل */
export interface PlaceDraft {
  key: string;
  governorate: Governorate | "";
  zone: "" | "center" | "outskirts";
  fee: string;
}
const ZONES = { "": "المركز والأطراف", center: "المركز", outskirts: "الأطراف" };

export const draftsOf = (rates: readonly CourierRate[]): PlaceDraft[] =>
  rates.map(({ governorate, isCenter, fee }) => ({
    key: crypto.randomUUID(),
    governorate: governorate ?? "",
    zone: isCenter === null ? "" : isCenter ? "center" : "outskirts",
    fee: String(fee),
  }));
export const ratesOf = (drafts: readonly PlaceDraft[]): CourierRate[] =>
  drafts.map(({ governorate, zone, fee }) => ({
    governorate: governorate || null,
    isCenter: zone === "" ? null : zone === "center",
    fee: Number(fee),
  }));

/** عمولة تختلف بالمكان. الحقول بلا أسماء، فلا تختلط بحقول النموذج الذي هي فيه */
export function PlaceRates({
  title,
  drafts,
  onChange,
  errors,
  hint,
}: {
  title: string;
  drafts: PlaceDraft[];
  onChange: (drafts: PlaceDraft[]) => void;
  errors: Record<string, string>;
  hint: string;
}) {
  const change = (key: string, next: Partial<PlaceDraft>) =>
    onChange(drafts.map((draft) => (draft.key === key ? { ...draft, ...next } : draft)));
  const [, error] = Object.entries(errors).find(([field]) => /rates/i.test(field)) ?? [];
  return (
    <fieldset className="@container grid gap-3">
      <legend className="font-semibold">{title}</legend>
      <p className="text-xs text-muted">{hint}</p>
      {drafts.map(({ key, governorate, zone, fee }, index) => (
        <div
          key={key}
          // بعرض البطاقة التي هو فيها لا بعرض الشاشة، ففي إحداهما بطاقة ضيقة على شاشة واسعة
          className="grid grid-cols-[1fr_auto] items-end gap-3 rounded-control bg-sand p-3 @lg:grid-cols-[1fr_1fr_7rem_auto]"
        >
          <div className="@max-lg:col-span-2">
            <SelectField
              label="المحافظة"
              value={governorate}
              onChange={(event) =>
                change(key, { governorate: event.target.value as PlaceDraft["governorate"] })
              }
            >
              <option value="">كل المحافظات</option>
              <LabelOptions labels={GOVERNORATES} />
            </SelectField>
          </div>
          <div className="@max-lg:col-span-2">
            <SelectField
              label="أي جزء منها"
              value={zone}
              onChange={(event) => change(key, { zone: event.target.value as PlaceDraft["zone"] })}
            >
              <LabelOptions labels={ZONES} />
            </SelectField>
          </div>
          <TextField
            label="العمولة (د.ع)"
            type="number"
            inputMode="numeric"
            min={0}
            max={MOST_PAY}
            dir="ltr"
            required
            value={fee}
            onChange={(event) => change(key, { fee: event.target.value })}
          />
          <Button
            variant="quiet"
            aria-label={`أزل السطر ${index + 1}`}
            onClick={() => onChange(drafts.filter((draft) => draft.key !== key))}
          >
            <X aria-hidden className="size-4" />
          </Button>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      )}
      <Button
        variant="secondary"
        className="justify-self-start"
        onClick={() =>
          onChange([
            ...drafts,
            { key: crypto.randomUUID(), governorate: "", zone: "outskirts", fee: "" },
          ])
        }
      >
        <Plus aria-hidden className="size-4" />
        مكان بعمولة أخرى
      </Button>
    </fieldset>
  );
}
