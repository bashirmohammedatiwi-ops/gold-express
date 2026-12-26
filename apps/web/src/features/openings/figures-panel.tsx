"use client";

import { can, OFFICE_NUMBERS, type OfficeNumber, type Opening } from "@dahab/shared";
import clsx from "clsx";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import {
  Badge,
  Button,
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  Lines,
  Notice,
  Panel,
  PanelTitle,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { AmountField } from "./amount-dialog";

const CODES = Object.keys(OFFICE_NUMBERS) as OfficeNumber[];

/** لمن المبلغ إذا كان الرقم موجباً، ثم إذا كان سالباً. فلا يكتب الموظف إشارة ولا يقرؤها */
const SIDES: Record<OfficeNumber, readonly [plus: string, minus: string]> = {
  merchants: ["للتجار عندنا", "لنا عند التجار"],
  held: ["للفرع عند الإدارة", "للإدارة عند الفرع"],
};
export const directed = (code: OfficeNumber, amount: number): string =>
  amount === 0 ? "صفر" : `${SIDES[code][amount > 0 ? 0 : 1]} ${formatNumber(Math.abs(amount))}`;

/** رقمان من سجلات الإدارة يُقارنان بملفات الفرع. لولاهما لصدّقنا الملف وحده */
export function FiguresPanel({ opening: { id, figures } }: { opening: Opening }) {
  const mayEnter = can(useMe(), "openings.check");
  const [entering, setEntering] = useState(false);
  const [explaining, setExplaining] = useState<OfficeNumber>();
  return (
    <Panel id="figures">
      <PanelTitle
        aside={
          // تُدخل مرة واحدة قبل أن تُرى أرقام الفرع، فلا تُعدّل بعدها
          mayEnter && !figures && <Button onClick={() => setEntering(true)}>أدخل الأرقام</Button>
        }
      >
        أرقام الإدارة
      </PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        {!figures && (
          <p className="text-muted">
            تُكتب من سجلات الإدارة أولاً. بعدها تظهر أرقام الفرع، والعدّ، وأرصدة التجار.
          </p>
        )}
        {figures && (
          <>
            <Lines
              items={CODES.map((code) => [OFFICE_NUMBERS[code], directed(code, figures[code])])}
            />
            {!figures.hasOwnRecords && (
              <Notice tone="warn">
                لا سجل مستقلاً عند الإدارة لهذا الفرع، فتزيد الاتصالات بالتجار.
              </Notice>
            )}
            {figures.gaps.length === 0 && <Notice tone="good">مطابقة لملفات الفرع.</Notice>}
            {figures.gaps.map(({ code, batch, office, reason, document }) => (
              <div
                key={code}
                className={clsx(
                  "grid gap-2 rounded-control border p-4",
                  reason ? "border-line" : "border-bad",
                )}
              >
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <b>{OFFICE_NUMBERS[code]}</b>
                  <Badge tone={reason ? "good" : "bad"}>
                    {reason ? "مشروح، " : ""}الفرق {formatNumber(Math.abs(batch - office))}
                  </Badge>
                </p>
                <p className="text-muted">
                  في ملفات الفرع: {directed(code, batch)}. في سجلات الإدارة:{" "}
                  {directed(code, office)}
                </p>
                {reason && (
                  <p className="wrap-anywhere">
                    {reason} (الوثيقة: {document})
                  </p>
                )}
                {mayEnter && (
                  <Button
                    variant="secondary"
                    className="justify-self-start"
                    onClick={() => setExplaining(code)}
                  >
                    {reason ? "عدّل السبب" : "اكتب سبب الفرق"}
                  </Button>
                )}
              </div>
            ))}
          </>
        )}
      </div>
      {entering && <FiguresDialog id={id} onClose={() => setEntering(false)} />}
      {explaining && (
        <GapDialog id={id} code={explaining} onClose={() => setExplaining(undefined)} />
      )}
    </Panel>
  );
}

const sideName = (code: OfficeNumber) => `${code}-side`;

function FiguresDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const [hasOwnRecords, setOwnRecords] = useState(true);
  const save = useSave((fields: Record<string, string>) => {
    const signed = (code: OfficeNumber) =>
      fields[sideName(code)] === "minus" ? 0 - Number(fields[code]) : Number(fields[code]);
    return api(`/openings/${id}/figures`, {
      method: "PUT",
      body: { merchants: signed("merchants"), held: signed("held"), hasOwnRecords },
    });
  });
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="أرقام الإدارة"
      description="من سجلاتنا وكشوفنا، قبل أن نرى أرقام الفرع"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        {CODES.map((code) => (
          <fieldset key={code} className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
            <legend className="mb-2 font-bold">{OFFICE_NUMBERS[code]}</legend>
            <SelectField label="لمن المبلغ؟" name={sideName(code)} required defaultValue="">
              <ChooseOption />
              <option value="plus">{SIDES[code][0]}</option>
              <option value="minus">{SIDES[code][1]}</option>
            </SelectField>
            <AmountField label="المبلغ، د.ع" name={code} min={0} error={errors[code]} />
          </fieldset>
        ))}
        <CheckLine checked={hasOwnRecords} onChange={setOwnRecords}>
          هذه الأرقام من سجل عندنا، لا من الفرع
        </CheckLine>
        <FormActions save={save} label="احفظ الأرقام" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function GapDialog({ id, code, onClose }: { id: number; code: OfficeNumber; onClose: () => void }) {
  const save = useSave((fields: object) =>
    api(`/openings/${id}/gaps`, { method: "PUT", body: { ...fields, code } }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="سبب الفرق" description={OFFICE_NUMBERS[code]} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextArea label="من أين جاء الفرق؟" name="reason" required error={errors.reason} />
        <TextField
          label="رقم الوثيقة التي تثبته"
          name="document"
          required
          error={errors.document}
        />
        <Notice tone="neutral">يُمحى السبب إذا تغيّر أي رقم بعده.</Notice>
        <FormActions save={save} label="احفظ السبب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
