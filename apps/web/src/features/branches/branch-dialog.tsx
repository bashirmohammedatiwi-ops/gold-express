"use client";

import {
  BRANCH_STAGE_LABELS,
  BRANCH_STAGES,
  type Branch,
  type BranchStage,
  emergencyPhoneOf,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { GovernorateField, NamedOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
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
const INTAKE_HINTS: Record<Intake, string> = {
  open: "منه وإلى مناطقه.",
  paused: "المفتوح يكتمل كالمعتاد: توصيل وإرجاع وإقفال ودفع.",
  stopped: "يخرج موظفوه من النظام فوراً حتى يعود للعمل.",
};
function intakeOf(branch: Branch | null): Intake {
  if (branch && !branch.isActive) return "stopped";
  return branch?.pausedReason ? "paused" : "open";
}

export function BranchDialog({ branch, onClose }: { branch: Branch | null; onClose: () => void }) {
  const regions = useQuery(regionsQuery).data;
  const [stage, setStage] = useState<BranchStage>(branch?.stage ?? "working");
  const [intake, setIntake] = useState<Intake>(intakeOf(branch));
  const save = useSave((body: object) =>
    api(branch ? `/branches/${branch.id}` : "/branches", {
      method: branch ? "PATCH" : "POST",
      body,
    }),
  );
  const errors = fieldErrors(save.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const { regionId, pausedReason = null, ...fields } = formObject(event);
    save.mutate(
      {
        ...fields,
        regionId: numberOrNull(regionId),
        ...(branch && { isActive: intake !== "stopped", pausedReason }),
      },
      { onSuccess: onClose },
    );
  };
  // نموذج يبدأ بقائمة ناقصة يحفظ اختياراً خاطئاً
  if (!regions) return null;
  return (
    <Dialog title={branch ? `تعديل ${branch.name}` : "فرع جديد"} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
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
        <div className="sm:col-span-2">
          <SelectField
            label="العمل في هذا النظام"
            name="stage"
            value={stage}
            onChange={(event) => setStage(event.target.value as BranchStage)}
            hint={STAGE_HINTS[stage]}
            error={errors.stage}
          >
            {BRANCH_STAGES.map((one) => (
              <option key={one} value={one}>
                {BRANCH_STAGE_LABELS[one]}
              </option>
            ))}
          </SelectField>
        </div>
        {branch && (
          <div className="grid gap-4 sm:col-span-2">
            <SelectField
              label="الشحنات الجديدة"
              value={intake}
              onChange={(event) => setIntake(event.target.value as Intake)}
              hint={INTAKE_HINTS[intake]}
            >
              <option value="open">يستقبلها</option>
              <option value="paused">لا يستقبلها الآن</option>
              <option value="stopped">الفرع متوقف كله</option>
            </SelectField>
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
          </div>
        )}
        <FormActions save={save} label={branch ? "حفظ التعديل" : "فتح الفرع"} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
