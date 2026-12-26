"use client";

import { FAILURE_REASONS, OPERATIONS, type Operation } from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import {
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
import { useSave } from "@/lib/queries";

/** تنفيذ عملية واحدة على شحنة. ما يُطلب كتابته يأتي من قواعد العملية نفسها */
export function OperationDialog({
  number,
  operation,
  courierId,
  postponeUntil,
  onDone,
  onClose,
}: {
  number: string;
  operation: Operation;
  /** المندوب الذي تُسجل عنه. بدونه هي من عمل المستخدم نفسه */
  courierId?: string | undefined;
  /** أبعد موعد يقبله الفرع، حيث يُعرف قبل الإرسال */
  postponeUntil?: string | null;
  onDone?: () => void;
  onClose: () => void;
}) {
  const { label, needs } = OPERATIONS[operation];
  // رقم واحد للنافذة كلها، فإعادة الضغط بعد انقطاع لا تنفذ العملية مرتين
  const [requestId] = useState(() => crypto.randomUUID());
  const save = useSave((body: object) =>
    api(`/shipments/${number}/operations`, { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={label} description={`الشحنة ${number}`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { note, ...fields } = formObject(event);
          save.mutate(
            { requestId, operation, courierId, ...fields, ...(note ? { note } : {}) },
            {
              onSuccess: () => {
                onDone?.();
                onClose();
              },
            },
          );
        }}
        className="grid gap-4"
      >
        {needs === "reason" && (
          <SelectField
            label="سبب عدم التسليم"
            name="reason"
            defaultValue=""
            required
            error={errors.reason}
          >
            <ChooseOption />
            <LabelOptions labels={FAILURE_REASONS} />
          </SelectField>
        )}
        {needs === "date" && (
          <TextField
            label="الموعد الجديد"
            name="postponedTo"
            type="date"
            min={isoDate(1)}
            max={postponeUntil ?? undefined}
            required
            error={errors.postponedTo}
          />
        )}
        <TextArea
          label={needs === "note" ? "السبب" : "ملاحظة (اختياري)"}
          name="note"
          required={needs === "note"}
          hint="تبقى في سجل الشحنة باسمك"
          error={errors.note}
        />
        <FormActions save={save} label={label} onCancel={onClose} />
      </form>
    </Dialog>
  );
}
