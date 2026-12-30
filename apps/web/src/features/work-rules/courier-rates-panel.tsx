"use client";

import { ratesText, type WorkRulesView } from "@dahab/shared";
import { useState } from "react";
import { FormActions, fieldErrors, Notice, Panel, PanelTitle } from "@/components/ui";
import { draftsOf, PlaceRates, ratesOf } from "@/features/couriers/place-rates";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

const TITLE = "عمولة المندوب حسب المكان";

/** فرع كتب عمولة عامة لا يأخذ أسطر الشركة: الأقرب يغلب ولو كان أعم */
function hintOf(branchId: number | null, { companyRates, own }: WorkRulesView): string {
  const rule = "تغلب العمولة العامة. والأدق أولاً: المحافظة وجزؤها، ثم المحافظة كلها، ثم الجزء.";
  const company = branchId === null ? null : ratesText(companyRates);
  if (!company) return rule;
  return own.rules.courierCommission === undefined
    ? `${rule} وما لا يُكتب هنا يتبع الشركة: ${company}.`
    : `${rule} كتبتَ للفرع عمولة عامة، فلا يأخذ أسطر الشركة: ${company}.`;
}

export function CourierRatesPanel({
  branchId,
  view,
  canWrite,
}: {
  branchId: number | null;
  view: WorkRulesView;
  canWrite: boolean;
}) {
  const [drafts, setDrafts] = useState(draftsOf(view.own.courierRates));
  const save = useSave((body: object) => api("/work-rules/courier-rates", { method: "PUT", body }));
  if (!canWrite) {
    const rates = ratesText(view.own.courierRates) ?? ratesText(view.companyRates);
    return (
      <Panel>
        <PanelTitle>{TITLE}</PanelTitle>
        <p className="px-5 pb-5">{rates ?? "لا تختلف من مكان إلى مكان."}</p>
      </Panel>
    );
  }
  return (
    <Panel>
      <PanelTitle>{TITLE}</PanelTitle>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ branchId, courierRates: ratesOf(drafts) });
        }}
        className="grid gap-3 p-5 pt-1"
      >
        <PlaceRates
          title="الأماكن التي تختلف"
          hint={hintOf(branchId, view)}
          drafts={drafts}
          onChange={setDrafts}
          errors={fieldErrors(save.error)}
        />
        {save.isSuccess && <Notice tone="good">حُفظت، وتسري على كل تسليم من الآن.</Notice>}
        <FormActions save={save} label="حفظ العمولات" />
      </form>
    </Panel>
  );
}
