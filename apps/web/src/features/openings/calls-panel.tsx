"use client";

import { can, OPENING_CALL_LABELS, type Opening, type OpeningCallResult } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import {
  Badge,
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Panel,
  PanelTitle,
  Row,
  Rows,
  SelectField,
  TextArea,
  type Tone,
  textLink,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";

type Call = Opening["calls"][number];
const TONES: Record<OpeningCallResult, Tone> = {
  confirmed: "good",
  denied: "bad",
  no_answer: "warn",
  no_phone: "warn",
};

/** الإدارة تسأل التجار عن أرصدتهم مباشرة: أكبرهم، وبعضهم بالقرعة حتى لا يعرف الفرع من سيُسأل */
export function CallsPanel({ opening: { id, calls } }: { opening: Opening }) {
  const mayCall = can(useMe(), "openings.check");
  const [calling, setCalling] = useState<Call>();
  if (calls.length === 0) return null;
  return (
    <Panel id="calls">
      <PanelTitle>اتصل بهؤلاء التجار</PanelTitle>
      <Rows>
        {calls.map((call) => (
          <Row
            key={call.merchantId}
            title={
              <Link href={`/merchants/${call.merchantId}`} className={textLink}>
                {call.name}
              </Link>
            }
            detail={[
              call.isLargest ? "من أكبر الأرصدة" : "من القرعة",
              call.calledByName && `اتصل ${call.calledByName}`,
              call.note,
            ]
              .filter(Boolean)
              .join("، ")}
            asideBelow
            aside={
              <span className="flex flex-wrap items-center gap-2.5">
                <b className="tabular-nums">{formatNumber(call.amount)}</b>
                {call.result && (
                  <Badge tone={TONES[call.result]}>{OPENING_CALL_LABELS[call.result]}</Badge>
                )}
                {mayCall && (
                  <Button variant="secondary" onClick={() => setCalling(call)}>
                    {call.result ? "عدّل" : "ماذا قال؟"}
                  </Button>
                )}
              </span>
            }
          />
        ))}
      </Rows>
      {calling && <CallDialog id={id} call={calling} onClose={() => setCalling(undefined)} />}
    </Panel>
  );
}

function CallDialog({ id, call, onClose }: { id: number; call: Call; onClose: () => void }) {
  const save = useSave(({ result, note }: Record<string, string>) =>
    api(`/openings/${id}/calls/${call.merchantId}`, {
      method: "PUT",
      body: { result, note: note || null },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={call.name} description="اسأله كم له عندنا قبل أن تقول الرقم" onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <SelectField
          label={`رصيده في الملف ${formatNumber(call.amount)} د.ع. ماذا قال؟`}
          name="result"
          required
          defaultValue={call.result ?? ""}
          error={errors.result}
        >
          <ChooseOption />
          <LabelOptions labels={OPENING_CALL_LABELS} />
        </SelectField>
        <TextArea
          label="ملاحظة (اختياري)"
          name="note"
          defaultValue={call.note ?? ""}
          error={errors.note}
        />
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
