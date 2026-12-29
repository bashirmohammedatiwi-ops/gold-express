"use client";

import {
  inOrderWords,
  type OwnHandoverFlaw,
  type OwnHandoverItem,
  RETURN_FLAW_CODES,
  RETURN_FLAWS,
  type ReturnFlaw,
} from "@dahab/shared";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import { Button, Dialog, FormActions, TextField } from "@/components/ui";
import { formObject } from "@/lib/form";

const IDLE = { error: null, isPending: false };

/** ما وجده في راجع واحد. غير المذكور سليم، فلا يضغط على كل واحد */
export function FlawDialog({
  item,
  before,
  save = IDLE,
  onSave,
  onClear,
  onClose,
}: {
  item: OwnHandoverItem;
  before?: OwnHandoverFlaw | undefined;
  save?: { error: Error | null; isPending: boolean };
  onSave: (flaw: OwnHandoverFlaw) => void;
  /** تراجع: هو سليم */
  onClear?: (() => void) | undefined;
  onClose: () => void;
}) {
  const [flaw, setFlaw] = useState<ReturnFlaw | undefined>(before?.flaw);
  return (
    <Dialog title={`ماذا في طلب ${item.recipientName ?? item.number}؟`} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { note } = formObject(event);
          if (flaw) onSave({ number: item.number, flaw, note: note?.trim() || null });
        }}
      >
        <RadioCards
          title="ما المشكلة؟"
          name="flaw"
          options={RETURN_FLAW_CODES.map((value) => ({
            value,
            label: inOrderWords(RETURN_FLAWS[value]),
          }))}
          chosen={flaw}
          onChoose={setFlaw}
          error={undefined}
        />
        <TextField label="ماذا وجدت؟ (اختياري)" name="note" defaultValue={before?.note ?? ""} />
        {before && onClear && (
          <Button variant="quiet" onClick={onClear}>
            لا مشكلة، هو سليم
          </Button>
        )}
        <FormActions save={save} label="سجّل المشكلة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
