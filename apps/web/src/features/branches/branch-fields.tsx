"use client";

import {
  BRANCH_STAGE_LABELS,
  BRANCH_STAGES,
  type Branch,
  type BranchStage,
  emergencyPhoneOf,
  type Region,
} from "@dahab/shared";
import { GovernorateField, NamedOptions } from "@/components/choices";
import { RadioCards } from "@/components/radio-cards";
import { Panel, SelectField, TextField } from "@/components/ui";

const STAGE_HINTS: Record<BranchStage, string> = {
  not_started: "لا تصله شحنة ولا تخرج منه، ومناطقه لا تظهر للتجار.",
  handover: "ما زال على النظام القديم، ويستلم هنا ما يأتيه من فرع يعمل ويسلّمه.",
  alongside: "بدأ هنا مع بعض تجاره، والبقية على النظام القديم. لكل نظام رفه وصندوقه.",
  working: "كل عمله هنا.",
};

export const optionsOf = <Value extends string>(
  labels: Record<Value, string>,
  hints: Record<Value, string>,
  values: readonly Value[],
) => values.map((value) => ({ value, label: labels[value], about: hints[value] }));

/** بيانات الفرع وكيف يعمل. الحقول نفسها لفرع جديد ولتعديل فرع */
export function BranchFields({
  branch,
  regions,
  stage,
  onStage,
  errors,
}: {
  branch: Branch | null;
  regions: readonly Region[];
  stage: BranchStage;
  onStage: (stage: BranchStage) => void;
  errors: Record<string, string>;
}) {
  return (
    <>
      <Panel className="grid gap-4 p-5 sm:grid-cols-2">
        <TextField
          label="اسم الفرع"
          name="name"
          defaultValue={branch?.name}
          required
          error={errors.name}
        />
        <TextField
          label="الرمز"
          name="code"
          dir="ltr"
          defaultValue={branch?.code}
          placeholder="NJF"
          required
          error={errors.code}
          hint="يظهر على ملصق الشحنة"
        />
        <GovernorateField defaultValue={branch?.governorate ?? ""} error={errors.governorate} />
        <SelectField
          label="الإقليم"
          name="regionId"
          defaultValue={branch?.regionId ?? ""}
          error={errors.regionId}
        >
          <option value="">بلا إقليم</option>
          <NamedOptions items={regions.filter((r) => r.isActive || r.id === branch?.regionId)} />
        </SelectField>
        <TextField
          label="الهاتف (اختياري)"
          name="phone"
          dir="ltr"
          defaultValue={branch?.phone ?? ""}
          error={errors.phone}
        />
        <TextField
          label="رقم الإسعاف (اختياري)"
          name="emergencyPhone"
          dir="ltr"
          inputMode="numeric"
          defaultValue={branch?.emergencyPhone ?? ""}
          hint={
            branch
              ? `يؤكده مدير الفرع بمكالمة. وإذا بقي فارغاً يظهر للمندوب ${emergencyPhoneOf(branch.governorate)}`
              : "يؤكده مدير الفرع بمكالمة قبل أن يبدأ العمل"
          }
          error={errors.emergencyPhone}
        />
        <div className="sm:col-span-2">
          <TextField
            label="العنوان (اختياري)"
            name="address"
            defaultValue={branch?.address ?? ""}
            error={errors.address}
          />
        </div>
      </Panel>
      <Panel className="p-5">
        <RadioCards
          title="عمله في هذا النظام"
          name="stage"
          options={optionsOf(BRANCH_STAGE_LABELS, STAGE_HINTS, BRANCH_STAGES)}
          chosen={stage}
          onChoose={onStage}
          error={errors.stage}
        />
      </Panel>
    </>
  );
}
