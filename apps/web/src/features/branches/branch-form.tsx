"use client";

import type { Branch, BranchStage } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { Page } from "@/components/page";
import { RadioCards } from "@/components/radio-cards";
import { FormActions, fieldErrors, Panel, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { regionsQuery, useSave } from "@/lib/queries";
import { BranchFields, optionsOf } from "./branch-fields";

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
function intakeOf(branch: Branch): Intake {
  if (!branch.isActive) return "stopped";
  return branch.pausedReason ? "paused" : "open";
}

/** تعديل فرع. الجديد في open-branch.tsx، ومعه موظفوه ومساراته ومناطقه */
export function BranchForm({ branch }: { branch: Branch }) {
  const router = useRouter();
  const regions = useQuery(regionsQuery).data;
  const [stage, setStage] = useState<BranchStage>(branch.stage);
  const [intake, setIntake] = useState<Intake>(intakeOf(branch));
  const save = useSave((body: object) => api(`/branches/${branch.id}`, { method: "PATCH", body }));
  const back = `/branches/${branch.id}`;
  const leave = () => router.push(back);
  const errors = fieldErrors(save.error);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    const { regionId, pausedReason = null, intake: _, ...fields } = formObject(event);
    save.mutate(
      {
        ...fields,
        ...{ regionId: numberOrNull(regionId), isActive: intake !== "stopped", pausedReason },
      },
      { onSuccess: leave },
    );
  };
  // نموذج يبدأ بقائمة ناقصة يحفظ اختياراً خاطئاً
  if (!regions) return null;
  return (
    <Page title={`تعديل ${branch.name}`} back={{ href: back, label: "رجوع" }}>
      <form onSubmit={submit} className="flex max-w-4xl min-w-0 flex-col gap-4.5">
        <BranchFields {...{ branch, regions, stage, errors }} onStage={setStage} />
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
        <Panel className="p-5">
          <FormActions save={save} label="حفظ التعديل" onCancel={leave} />
        </Panel>
      </form>
    </Page>
  );
}
