"use client";

import { CARD_LIMIT_CODES, CARD_LIMITS, type CustomerCardSettings } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  CheckLine,
  FormActions,
  fieldErrors,
  More,
  Notice,
  Panel,
  PanelTitle,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { cardSettingsQuery, useSave } from "@/lib/queries";

/** حدود بطاقة الزبون. تُضبط قبل تشغيلها، وتسري من البحث التالي */
export function CardSettingsPanel() {
  const { data } = useQuery(cardSettingsQuery);
  return data ? <CardSettingsForm key={JSON.stringify(data)} settings={data} /> : null;
}

function CardSettingsForm({ settings }: { settings: CustomerCardSettings }) {
  const [sharesAddresses, setAddresses] = useState(settings.sharesAddresses);
  const [sharesScores, setScores] = useState(settings.sharesScores);
  const save = useSave((body: object) => api("/customer-card/settings", { method: "PUT", body }));
  const errors = fieldErrors(save.error);
  return (
    <Panel>
      <PanelTitle>بطاقة الزبون: ما يظهر من تجار آخرين</PanelTitle>
      <form
        className="grid gap-4 p-5"
        onSubmit={(event) => {
          const typed = formObject(event);
          const limits = CARD_LIMIT_CODES.map((code) => [code, Number(typed[code])]);
          save.mutate({ sharesAddresses, sharesScores, ...Object.fromEntries(limits) });
        }}
      >
        <CheckLine checked={sharesScores} onChange={setScores}>
          درجة الزبون من شحنات كل التجار، بلا اسم أي منهم
        </CheckLine>
        <CheckLine checked={sharesAddresses} onChange={setAddresses}>
          عنوان زبون مسجل عند تاجر آخر، بلا اسمه
        </CheckLine>
        <Notice tone="neutral">
          بدونهما يرى التاجر زبائنه هو ودرجتهم عنده فقط. تشغيل أي منهما ينتظر رأي المحامي.
        </Notice>
        <More label="حدود البحث">
          <div className="grid gap-4 sm:grid-cols-2">
            {CARD_LIMIT_CODES.map((code) => (
              <TextField
                key={code}
                label={CARD_LIMITS[code]}
                name={code}
                type="number"
                min={1}
                defaultValue={settings[code]}
                required
                error={errors[code]}
              />
            ))}
          </div>
        </More>
        <FormActions save={save} label="احفظ" />
      </form>
    </Panel>
  );
}
