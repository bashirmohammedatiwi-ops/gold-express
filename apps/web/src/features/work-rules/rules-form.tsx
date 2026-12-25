"use client";

import { WEEKDAYS, WORK_RULE_CODES, WORK_RULES, type WorkRulesView } from "@dahab/shared";
import { useState } from "react";
import {
  CheckGroup,
  CheckLine,
  FormActions,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

const DAYS = WEEKDAYS.map((name, day): [string, string] => [String(day), name]);

/** الحقل الفارغ يتبع الشركة، أو القيمة الأولية في صفحة الشركة نفسها */
export function RulesForm({
  branchId,
  view,
  canWrite,
}: {
  branchId: number | null;
  view: WorkRulesView;
  canWrite: boolean;
}) {
  const { rules, own } = view;
  const [daysOff, setDaysOff] = useState<string[] | null>(
    own.daysOff?.map(String) ?? (branchId === null ? view.daysOff.map(String) : null),
  );
  const save = useSave((body: object) => api("/work-rules", { method: "PUT", body }));
  const errors = fieldErrors(save.error);
  return (
    <Panel>
      <PanelTitle>أرقام العمل</PanelTitle>
      <form
        onSubmit={(event) => {
          const entries = Object.entries(formObject(event)).filter(([, value]) => value !== "");
          save.mutate({
            branchId,
            rules: Object.fromEntries(entries.map(([code, value]) => [code, Number(value)])),
            daysOff: daysOff?.map(Number) ?? null,
          });
        }}
        className="p-5 pt-2"
      >
        <fieldset disabled={!canWrite} className="grid gap-4 sm:grid-cols-2">
          {WORK_RULE_CODES.map((code) => {
            const { label, unit, min, max } = WORK_RULES[code];
            return (
              <TextField
                key={code}
                label={label}
                name={code}
                type="number"
                min={min}
                max={max}
                defaultValue={own.rules[code] ?? ""}
                placeholder={formatNumber(rules[code])}
                hint={
                  own.rules[code] === undefined
                    ? `${unit}. يعمل الآن بـ ${formatNumber(rules[code])}`
                    : unit
                }
                error={errors[`rules.${code}`]}
              />
            );
          })}
          <div className="sm:col-span-2">
            {branchId !== null && (
              <CheckLine
                checked={daysOff === null}
                onChange={(follows) => setDaysOff(follows ? null : view.daysOff.map(String))}
              >
                أيام العطلة الأسبوعية كما في الشركة
              </CheckLine>
            )}
            {daysOff !== null && (
              <CheckGroup
                title="أيام العطلة الأسبوعية"
                options={DAYS}
                chosen={daysOff}
                onChange={setDaysOff}
                error={errors.daysOff}
              />
            )}
          </div>
          {save.isSuccess && (
            <div className="sm:col-span-2">
              <Notice tone="good">حُفظت، وتسري من الآن.</Notice>
            </div>
          )}
          {canWrite && <FormActions save={save} label="حفظ الأرقام" />}
        </fieldset>
      </form>
    </Panel>
  );
}
