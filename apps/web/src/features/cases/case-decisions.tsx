"use client";

import { CASE_DECISION_LABELS, type Case, type CaseDecision } from "@dahab/shared";
import { useState } from "react";
import { Button, Dialog, FormActions, fieldErrors, Notice, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** ماذا يحدث للمال بعد كل قرار */
const EFFECTS: Record<CaseDecision, string> = {
  company_bears: "يُسجل خسارة على الفرع، وتُغلق القضية.",
  employee_bears: "يصير ديناً على الموظف، وتُغلق القضية.",
  cash_found: "عُدّه أولاً. يدخل صندوقك، وتُغلق القضية.",
  approve_return: "بعد موافقتك يصرفه موظف نقد آخر من صندوقه.",
  cash_returned: "يخرج من صندوقك، وتُغلق القضية.",
  settle_absent: "كل ما عليه يصير نقصاً باسمه، ويُدفع للتجار حقهم.",
};

export function CaseDecisions({ item }: { item: Case }) {
  const [decision, setDecision] = useState<CaseDecision>();
  return (
    <div className="flex flex-wrap gap-2">
      {item.decisions.map((code) => (
        <Button key={code} variant="secondary" onClick={() => setDecision(code)}>
          {CASE_DECISION_LABELS[code]}
        </Button>
      ))}
      {decision && (
        <DecideDialog item={item} decision={decision} onClose={() => setDecision(undefined)} />
      )}
    </div>
  );
}

function DecideDialog({
  item: { id, value, heldByName },
  decision,
  onClose,
}: {
  item: Case;
  decision: CaseDecision;
  onClose: () => void;
}) {
  const save = useSave((note: string | undefined) =>
    api(`/cases/${id}/decision`, { method: "POST", body: { decision, note } }),
  );
  return (
    <Dialog
      title={CASE_DECISION_LABELS[decision]}
      description={value === null ? heldByName : `${heldByName}، ${formatNumber(value)} د.ع`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onClose })}
        className="grid gap-4"
      >
        <Notice tone="neutral">{EFFECTS[decision]}</Notice>
        <TextArea label="السبب" name="note" error={fieldErrors(save.error).note} />
        <FormActions save={save} label="أؤكد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
