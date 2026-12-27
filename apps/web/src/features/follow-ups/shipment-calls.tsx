"use client";

import {
  CALL_PARTIES,
  CALL_RESULT_CODES,
  CALL_RESULTS,
  type CallParty,
  type CallResult,
  callResult,
  can,
  mayAnswer,
  type Shipment,
} from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { NoteDialog } from "@/components/note-dialog";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";

/** من صفحة الشحنة: اتصل الزبون بنا، أو يحتاج المندوب الواقف عنده من يتصل */
export function ShipmentCalls({ shipment }: { shipment: Shipment }) {
  const me = useMe();
  const [open, setOpen] = useState<"record" | "request">();
  const close = () => setOpen(undefined);
  const { number, status, direction } = shipment;
  if (direction === "return") return null;
  const isOut = status === "out_for_delivery";
  return (
    <>
      {isOut && !shipment.carrier && can(me, "couriers.witness") && (
        <Button variant="secondary" onClick={() => setOpen("request")}>
          المندوب عند الزبون، اطلب اتصالاً
        </Button>
      )}
      {(isOut || status === "at_warehouse") && can(me, "shipments.follow_up") && (
        <Button variant="secondary" onClick={() => setOpen("record")}>
          سجّل اتصالاً
        </Button>
      )}
      {open === "record" && <RecordDialog number={number} onClose={close} />}
      {open === "request" && (
        <NoteDialog
          path={`/shipments/${number}/call-requests`}
          title="اتصال عاجل"
          description="تصل أول القائمة، ويأخذها أول موظف متابعة."
          label="ماذا يحتاج المندوب؟"
          action="اطلب الاتصال"
          onClose={close}
        />
      )}
    </>
  );
}

const NEEDS_DATE = { label: "الموعد", name: "postponedTo", type: "date" } as const;
const NEEDS_PHONE = { label: "الرقم الآخر", name: "phone", type: "tel", dir: "ltr" } as const;

function RecordDialog({ number, onClose }: { number: string; onClose: () => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [party, setParty] = useState<CallParty>("customer");
  const [result, setResult] = useState<CallResult>();
  const save = useSave((body: object) =>
    api(`/shipments/${number}/calls`, { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  const needs = result && callResult(result).needs;
  const labels = CALL_RESULT_CODES.filter((code) => mayAnswer(code, party, null)).map((code) => [
    code,
    CALL_RESULTS[code].label,
  ]);
  return (
    <Dialog title="سجّل اتصالاً" description={`الشحنة ${number}`} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) =>
          save.mutate(
            { requestId, postponedTo: null, phone: null, note: null, ...formObject(event) },
            { onSuccess: onClose },
          )
        }
      >
        <SelectField
          label="من تكلمت معه؟"
          name="party"
          value={party}
          onChange={(event) => {
            setParty(event.target.value as CallParty);
            setResult(undefined);
          }}
        >
          <LabelOptions labels={CALL_PARTIES} />
        </SelectField>
        <SelectField
          label="ماذا قال؟"
          name="result"
          value={result ?? ""}
          required
          error={errors.result}
          onChange={(event) => setResult(event.target.value as CallResult)}
        >
          <ChooseOption />
          <LabelOptions labels={Object.fromEntries(labels)} />
        </SelectField>
        {needs === "date" && (
          <TextField {...NEEDS_DATE} min={isoDate()} required error={errors.postponedTo} />
        )}
        {needs === "phone" && <TextField {...NEEDS_PHONE} required error={errors.phone} />}
        <TextArea
          label={needs === "note" ? "العنوان كما قاله" : "ملاحظة (اختياري)"}
          name="note"
          required={needs === "note"}
          error={errors.note}
        />
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
