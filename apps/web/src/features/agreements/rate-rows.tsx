"use client";

import { type AgreementInput, GOVERNORATES, type Governorate } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { BranchField, LabelOptions, NamedOptions } from "@/components/choices";
import { Button, SelectField, TextField } from "@/components/ui";
import { numberOrNull } from "@/lib/form";
import { areasQuery } from "@/lib/queries";

/** سطر سعر كما يُكتب في النموذج. zone هو جزء المحافظة: كلها، أو مركزها، أو أطرافها، أو رقم منطقة */
export interface RateDraft {
  key: string;
  originBranchId: string;
  governorate: Governorate | "";
  zone: string;
  fee: string;
}

const ZONES = { "": "المحافظة كلها", center: "المركز", outskirts: "الأطراف" };

export const newRate = (): RateDraft => ({
  key: crypto.randomUUID(),
  originBranchId: "",
  governorate: "",
  zone: "",
  fee: "",
});

export function rateOf({
  originBranchId,
  governorate,
  zone,
  fee,
}: RateDraft): AgreementInput["rates"][number] {
  const isArea = zone !== "" && !(zone in ZONES);
  return {
    originBranchId: numberOrNull(originBranchId),
    areaId: isArea ? Number(zone) : null,
    governorate: isArea || governorate === "" ? null : governorate,
    isCenter: zone === "center" ? true : zone === "outskirts" ? false : null,
    fee: Number(fee),
  };
}

export function RateRows({
  rates,
  onChange,
}: {
  rates: RateDraft[];
  onChange: (rates: RateDraft[]) => void;
}) {
  const change = (key: string, next: Partial<RateDraft>) =>
    onChange(rates.map((rate) => (rate.key === key ? { ...rate, ...next } : rate)));
  return (
    <div className="flex flex-col gap-5 p-5">
      {/* لا يُسأل أيهما يسري قبل أن يكون هناك سعران */}
      {rates.length > 1 && (
        <p className="text-muted">
          الأدق يفوز: المنطقة، ثم المركز أو الأطراف، ثم المحافظة كلها، ثم كل المحافظات.
        </p>
      )}
      {rates.map((rate, index) => (
        <RateRow
          key={rate.key}
          rate={rate}
          number={index + 1}
          onChange={(next) => change(rate.key, next)}
          {...(rates.length > 1
            ? { onRemove: () => onChange(rates.filter((r) => r.key !== rate.key)) }
            : {})}
        />
      ))}
      <Button
        variant="secondary"
        className="self-start"
        onClick={() => onChange([...rates, newRate()])}
      >
        <Plus aria-hidden className="size-4" />
        سعر آخر
      </Button>
    </div>
  );
}

function RateRow({
  rate,
  number,
  onChange,
  onRemove,
}: {
  rate: RateDraft;
  number: number;
  onChange: (next: Partial<RateDraft>) => void;
  onRemove?: () => void;
}) {
  const areas = (useQuery(areasQuery).data ?? []).filter(
    (area) => area.governorate === rate.governorate && area.isActive,
  );
  return (
    <fieldset className="grid items-end gap-4 border-line not-first:border-t not-first:pt-5 sm:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_1fr_auto]">
      <legend className="sr-only">السعر {number}</legend>
      <BranchField
        label="من فرع"
        name={`origin-${rate.key}`}
        every="كل الفروع"
        value={rate.originBranchId}
        onChange={(event) => onChange({ originBranchId: event.target.value })}
      />
      <SelectField
        label="إلى محافظة"
        value={rate.governorate}
        onChange={(event) =>
          onChange({ governorate: event.target.value as RateDraft["governorate"], zone: "" })
        }
      >
        <option value="">كل المحافظات</option>
        <LabelOptions labels={GOVERNORATES} />
      </SelectField>
      <SelectField
        label="أي جزء منها"
        value={rate.zone}
        disabled={rate.governorate === ""}
        onChange={(event) => onChange({ zone: event.target.value })}
      >
        <LabelOptions labels={ZONES} />
        <NamedOptions items={areas} />
      </SelectField>
      <TextField
        label="الأجرة (د.ع)"
        type="number"
        min={250}
        step={250}
        dir="ltr"
        value={rate.fee}
        onChange={(event) => onChange({ fee: event.target.value })}
        required
      />
      {onRemove && (
        <Button
          variant="quiet"
          aria-label={`احذف السعر ${number}`}
          className="justify-self-start"
          onClick={onRemove}
        >
          <X aria-hidden className="size-4" />
          <span className="sm:hidden">احذف السعر {number}</span>
        </Button>
      )}
    </fieldset>
  );
}
