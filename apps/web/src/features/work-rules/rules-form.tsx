"use client";

import {
  RULE_GROUPS,
  type RuleGroup,
  ratesText,
  ruleChoices,
  ruleShown,
  WEEKDAYS,
  WORK_RULE_CODES,
  WORK_RULES,
  type WorkRule,
  type WorkRulesView,
} from "@dahab/shared";
import { Fragment, useState } from "react";
import {
  CheckGroup,
  CheckLine,
  FormActions,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  SelectField,
  TextField,
} from "@/components/ui";
import { draftsOf, PlaceRates, ratesOf } from "@/features/couriers/place-rates";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

const GROUPS = Object.entries(RULE_GROUPS) as [RuleGroup, string][];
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
  const { own } = view;
  const [daysOff, setDaysOff] = useState<string[] | null>(
    own.daysOff?.map(String) ?? (branchId === null ? view.daysOff.map(String) : null),
  );
  const [drafts, setDrafts] = useState(draftsOf(own.courierRates));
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
            courierRates: ratesOf(drafts),
          });
        }}
        className="p-5 pt-2"
      >
        <fieldset disabled={!canWrite} className="grid gap-4 sm:grid-cols-2">
          {GROUPS.map(([group, title]) => (
            <Fragment key={group}>
              <h3 className="pt-2 text-base sm:col-span-2">{title}</h3>
              {WORK_RULE_CODES.filter((code) => WORK_RULES[code].group === group).map((code) => (
                <RuleField key={code} code={code} view={view} error={errors[`rules.${code}`]} />
              ))}
              {group === "cash" && (
                <div className="sm:col-span-2">
                  <PlaceRates
                    title="عمولة المندوب حسب المكان"
                    hint={ratesHint(branchId, view)}
                    drafts={drafts}
                    onChange={setDrafts}
                    errors={errors}
                  />
                </div>
              )}
            </Fragment>
          ))}
          <h3 className="pt-2 text-base sm:col-span-2">أيام العمل</h3>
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

/** فرع كتب عمولة عامة لا يأخذ أسطر الشركة: الأقرب يغلب ولو كان أعم */
function ratesHint(branchId: number | null, { companyRates, own }: WorkRulesView): string {
  const rule = "تغلب العمولة العامة. والأدق أولاً: المحافظة وجزؤها، ثم المحافظة كلها، ثم الجزء.";
  const company = branchId === null ? null : ratesText(companyRates);
  if (!company) return rule;
  return own.rules.courierCommission === undefined
    ? `${rule} وما لا يُكتب هنا يتبع الشركة: ${company}.`
    : `${rule} كتبتَ للفرع عمولة عامة، فلا يأخذ أسطر الشركة: ${company}.`;
}

function RuleField({
  code,
  view: { rules, own },
  error,
}: {
  code: WorkRule;
  view: WorkRulesView;
  error: string | undefined;
}) {
  const { label, unit, min, max } = WORK_RULES[code];
  const isOwn = own.rules[code] !== undefined;
  const choices = ruleChoices(code);
  if (choices) {
    return (
      <SelectField label={label} name={code} defaultValue={own.rules[code] ?? ""} error={error}>
        <option value="">{`كما هو الآن: ${ruleShown(code, rules[code])}`}</option>
        {choices.map((words, value) => (
          <option key={words} value={value}>
            {words}
          </option>
        ))}
      </SelectField>
    );
  }
  return (
    <TextField
      label={label}
      name={code}
      type="number"
      min={min}
      max={max}
      defaultValue={own.rules[code] ?? ""}
      placeholder={formatNumber(rules[code])}
      hint={isOwn ? unit : `${unit}. يعمل الآن بـ ${formatNumber(rules[code])}`}
      error={error}
    />
  );
}
