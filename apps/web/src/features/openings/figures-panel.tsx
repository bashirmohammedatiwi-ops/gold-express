"use client";

import { can, OFFICE_NUMBERS, type OfficeNumber, type Opening } from "@dahab/shared";
import { useState } from "react";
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
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { AmountField } from "./amount-dialog";

const CODES = Object.keys(OFFICE_NUMBERS) as OfficeNumber[];

/** رقمان من سجلات الإدارة يُقارنان بملفات الفرع. لولاهما لصدّقنا الملف وحده */
export function FiguresPanel({ opening: { id, figures } }: { opening: Opening }) {
  const mayEnter = can(useMe(), "openings.check");
  const [entering, setEntering] = useState(false);
  const [explaining, setExplaining] = useState<OfficeNumber>();
  return (
    <Panel>
      <PanelTitle
        aside={
          mayEnter && (
            <Button variant={figures ? "secondary" : "primary"} onClick={() => setEntering(true)}>
              {figures ? "عدّل الأرقام" : "أدخل الأرقام"}
            </Button>
          )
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
              items={CODES.map((code) => [OFFICE_NUMBERS[code], formatNumber(figures[code])])}
            />
            {!figures.hasOwnRecords && (
              <Notice tone="warn">
                لا سجل مستقلاً عند الإدارة لهذا الفرع، فتزيد الاتصالات بالتجار.
              </Notice>
            )}
            {figures.gaps.length === 0 && <Notice tone="good">مطابقة لملفات الفرع.</Notice>}
            {figures.gaps.map(({ code, batch, office, reason, document }) => (
              <div key={code} className="grid gap-2 rounded-control border border-bad p-4">
                <p className="flex flex-wrap items-center justify-between gap-2">
                  <b>{OFFICE_NUMBERS[code]}</b>
                  <Badge tone={reason ? "warn" : "bad"}>
                    الفرق {formatNumber(Math.abs(batch - office))}
                  </Badge>
                </p>
                <p className="text-muted">
                  في ملفات الفرع <bdi dir="ltr">{formatNumber(batch)}</bdi>، وعند الإدارة{" "}
                  <bdi dir="ltr">{formatNumber(office)}</bdi>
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
      {entering && <FiguresDialog id={id} figures={figures} onClose={() => setEntering(false)} />}
      {explaining && (
        <GapDialog id={id} code={explaining} onClose={() => setExplaining(undefined)} />
      )}
    </Panel>
  );
}

function FiguresDialog({
  id,
  figures,
  onClose,
}: {
  id: number;
  figures: Opening["figures"];
  onClose: () => void;
}) {
  const [hasOwnRecords, setOwnRecords] = useState(figures?.hasOwnRecords ?? true);
  const save = useSave(({ merchants, held }: Record<string, string>) =>
    api(`/openings/${id}/figures`, {
      method: "PUT",
      body: { merchants: Number(merchants), held: Number(held), hasOwnRecords },
    }),
  );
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
          <AmountField
            key={code}
            label={`${OFFICE_NUMBERS[code]}، د.ع`}
            name={code}
            defaultValue={figures?.[code]}
            error={errors[code]}
            hint="اكتبه سالباً إذا كان بالعكس"
          />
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
