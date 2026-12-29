"use client";

import { WEEKDAYS, type WorkRulesView } from "@dahab/shared";
import { useState } from "react";
import {
  CheckGroup,
  CheckLine,
  FormActions,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

const DAYS = WEEKDAYS.map((name, day): [string, string] => [String(day), name]);

/** أيام العطلة الأسبوعية: للشركة، أو لفرع يختلف عنها */
export function WeekendPanel({
  branchId,
  view: { own, daysOff },
  canWrite,
}: {
  branchId: number | null;
  view: WorkRulesView;
  canWrite: boolean;
}) {
  const here = own.daysOff ?? (branchId === null ? daysOff : null);
  const [chosen, setChosen] = useState<string[] | null>(here?.map(String) ?? null);
  const save = useSave((days: number[] | null) =>
    api("/work-rules/days-off", { method: "PUT", body: { branchId, daysOff: days } }),
  );
  if (!canWrite) {
    const names = daysOff.map((day) => WEEKDAYS[day]).join("، ");
    return (
      <Panel>
        <PanelTitle>أيام العطلة الأسبوعية</PanelTitle>
        <p className="px-5 pb-5">{names || "لا عطلة. يعمل كل يوم."}</p>
      </Panel>
    );
  }
  return (
    <Panel>
      <PanelTitle>أيام العطلة الأسبوعية</PanelTitle>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(chosen?.map(Number) ?? null);
        }}
        className="grid gap-3 p-5 pt-1"
      >
        {branchId !== null && (
          <CheckLine
            checked={chosen === null}
            onChange={(follows) => setChosen(follows ? null : daysOff.map(String))}
          >
            كما في الشركة
          </CheckLine>
        )}
        {chosen !== null && (
          <CheckGroup
            title="لا يُحسب يوم منها من مدة"
            options={DAYS}
            chosen={chosen}
            onChange={setChosen}
            error={fieldErrors(save.error).daysOff}
          />
        )}
        {save.isSuccess && <Notice tone="good">حُفظت، وتسري من الآن.</Notice>}
        <FormActions save={save} label="حفظ الأيام" />
      </form>
    </Panel>
  );
}
