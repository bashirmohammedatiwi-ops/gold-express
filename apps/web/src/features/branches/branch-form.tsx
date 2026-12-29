"use client";

import {
  BRANCH_STAGE_LABELS,
  BRANCH_STAGES,
  type Branch,
  type BranchStage,
  emergencyPhoneOf,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { MapPin, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { GovernorateField, NamedOptions } from "@/components/choices";
import { Page } from "@/components/page";
import { RadioCards } from "@/components/radio-cards";
import {
  FormActions,
  fieldErrors,
  IconTile,
  Panel,
  PanelTitle,
  Row,
  Rows,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { regionsQuery, useSave } from "@/lib/queries";

const STAGE_HINTS: Record<BranchStage, string> = {
  not_started: "لا تصله شحنة ولا تخرج منه، ومناطقه لا تظهر للتجار.",
  handover: "ما زال على النظام القديم، ويستلم هنا ما يأتيه من فرع يعمل ويسلّمه.",
  alongside: "بدأ هنا مع بعض تجاره، والبقية على النظام القديم. لكل نظام رفه وصندوقه.",
  working: "كل عمله هنا.",
};
/** الجديدة وحدها تتوقف، أو الفرع كله */
type Intake = "open" | "paused" | "stopped";
const INTAKES: Record<Intake, string> = {
  open: "يستقبلها",
  paused: "لا يستقبلها الآن",
  stopped: "الفرع متوقف كله",
};
const INTAKE_HINTS: Record<Intake, string> = {
  open: "منه وإلى مناطقه.",
  paused: "المفتوح يكتمل كالمعتاد: توصيل وإرجاع واستلام نقد ودفع.",
  stopped: "يخرج موظفوه من النظام فوراً حتى يعود للعمل.",
};
function intakeOf(branch: Branch | null): Intake {
  if (branch && !branch.isActive) return "stopped";
  return branch?.pausedReason ? "paused" : "open";
}

const optionsOf = <Value extends string>(
  labels: Record<Value, string>,
  hints: Record<Value, string>,
  values: readonly Value[],
) => values.map((value) => ({ value, label: labels[value], about: hints[value] }));

/** فرع جديد، أو تعديل فرع. branch تبقى null للجديد */
export function BranchForm({ branch }: { branch: Branch | null }) {
  const router = useRouter();
  const regions = useQuery(regionsQuery).data;
  const [stage, setStage] = useState<BranchStage>(branch?.stage ?? "not_started");
  const [intake, setIntake] = useState<Intake>(intakeOf(branch));
  const save = useSave((body: object) =>
    api(branch ? `/branches/${branch.id}` : "/branches", {
      method: branch ? "PATCH" : "POST",
      body,
    }),
  );
  const back = branch ? `/branches/${branch.id}` : "/branches";
  const leave = () => router.push(back);
  const errors = fieldErrors(save.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const { regionId, pausedReason = null, intake: _, ...fields } = formObject(event);
    save.mutate(
      {
        ...fields,
        regionId: numberOrNull(regionId),
        ...(branch && { isActive: intake !== "stopped", pausedReason }),
      },
      { onSuccess: leave },
    );
  };
  // نموذج يبدأ بقائمة ناقصة يحفظ اختياراً خاطئاً
  if (!regions) return null;
  return (
    <Page title={branch ? `تعديل ${branch.name}` : "فرع جديد"} back={{ href: back, label: "رجوع" }}>
      <div className="grid items-start gap-4.5 xl:grid-cols-[1.6fr_1fr]">
        <form onSubmit={submit} className="flex min-w-0 flex-col gap-4.5">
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
              <NamedOptions
                items={regions.filter((r) => r.isActive || r.id === branch?.regionId)}
              />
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
              onChoose={setStage}
              error={errors.stage}
            />
          </Panel>
          {branch && (
            <Panel className="flex flex-col gap-4 p-5">
              <RadioCards
                title="الشحنات الجديدة"
                name="intake"
                options={optionsOf(INTAKES, INTAKE_HINTS, ["open", "paused", "stopped"])}
                chosen={intake}
                onChoose={setIntake}
                error={errors.isActive}
              />
              {intake === "paused" && (
                <TextField
                  label="السبب"
                  name="pausedReason"
                  defaultValue={branch.pausedReason ?? ""}
                  required
                  error={errors.pausedReason}
                  hint="لفريقنا. التاجر يرى أن الفرع لا يستقبل شحنات جديدة الآن"
                />
              )}
            </Panel>
          )}
          <Panel className="p-5">
            <FormActions
              save={save}
              label={branch ? "حفظ التعديل" : "فتح الفرع"}
              onCancel={leave}
            />
          </Panel>
        </form>
        {!branch && <Afterwards />}
      </div>
    </Page>
  );
}

const Afterwards = () => (
  <Panel className="bg-sand!">
    <PanelTitle>بعد الحفظ</PanelTitle>
    <Rows>
      <Row
        mark={<IconTile icon={UserPlus} tone="brand" />}
        title="أضف مديره"
        detail="حتى يدير موظفيه بنفسه"
      />
      <Row
        mark={<IconTile icon={MapPin} tone="brand" />}
        title="حدد مناطقه وأسعارها"
        detail="بلا سعر لا تُقبل شحنة إليها"
      />
    </Rows>
  </Panel>
);
