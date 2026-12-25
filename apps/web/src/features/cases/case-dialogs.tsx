"use client";

import {
  CASE_DECISION_LABELS,
  CASE_KIND_LABELS,
  CASE_OUTCOMES,
  CASE_STEPS,
  type CaseDecision,
  type CaseDetail,
  type CaseStep,
  CLOSING_OUTCOMES,
  WAITING_FOR,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { NoteDialog } from "@/components/note-dialog";
import { Dialog, FormActions, fieldErrors, Notice, SelectField, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { caseColleaguesQuery } from "@/lib/work-queries";

interface Props {
  item: CaseDetail;
  onClose: () => void;
}
const titleOf = ({ id, kind }: CaseDetail) => `القضية ${id}، ${CASE_KIND_LABELS[kind]}`;

/** سؤال كل خطوة تكفيها كتابة */
const QUESTIONS: Record<"note" | "resume" | "ask_decision" | "reopen", string> = {
  note: "ماذا عرفت أو فعلت؟",
  resume: "ما الجواب؟",
  ask_decision: "ما الذي ثبت، وماذا تقترح؟",
  reopen: "ما الجديد؟",
};

export const StepDialog = ({ item, step, onClose }: Props & { step: keyof typeof QUESTIONS }) => (
  <NoteDialog
    path={`/cases/${item.id}/steps`}
    body={{ step }}
    title={CASE_STEPS[step]}
    description={titleOf(item)}
    label={QUESTIONS[step]}
    action="احفظ"
    onClose={onClose}
  />
);

/** خطوة فيها اختيار ومعه سببه */
function ChoiceDialog({
  item,
  step,
  effect,
  question,
  action,
  onClose,
  children,
}: Props & {
  step: CaseStep;
  /** ماذا يحدث بعدها */
  effect: string;
  question: string;
  action: string;
  children: (errors: Record<string, string>) => ReactNode;
}) {
  const save = useSave((fields: object) =>
    api(`/cases/${item.id}/steps`, { method: "POST", body: { step, ...fields } }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={CASE_STEPS[step]} description={titleOf(item)} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <Notice tone="neutral">{effect}</Notice>
        {children(errors)}
        <TextArea label={question} name="note" required error={errors.note} />
        <FormActions save={save} label={action} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export const WaitDialog = (props: Props) => (
  <ChoiceDialog
    {...props}
    step="wait"
    effect="تتوقف مهلتها حتى يصل الجواب. بعد 48 ساعة تعود إليك لتُحسم بما فيها."
    question="ماذا ننتظر منه؟"
    action="ننتظره"
  >
    {(errors) => (
      <SelectField
        label="من ننتظر؟"
        name="waitingFor"
        required
        defaultValue=""
        error={errors.waitingFor}
      >
        <ChooseOption />
        <LabelOptions labels={WAITING_FOR} />
      </SelectField>
    )}
  </ChoiceDialog>
);

export function AssignDialog(props: Props) {
  const people = useQuery(caseColleaguesQuery(props.item.id)).data ?? [];
  return (
    <ChoiceDialog
      {...props}
      step="assign"
      effect="يصير صاحبها، وموعدها لا يتغير."
      question="لماذا هو؟"
      action="حوّلها"
    >
      {(errors) => (
        <SelectField
          key={people.length}
          label="إلى من؟"
          name="ownerId"
          required
          defaultValue=""
          error={errors.ownerId}
        >
          <ChooseOption />
          {people.map(({ id, name, role }) => (
            <option key={id} value={id}>
              {name}، {role}
            </option>
          ))}
        </SelectField>
      )}
    </ChoiceDialog>
  );
}

export const CloseDialog = (props: Props) => (
  <ChoiceDialog
    {...props}
    step="close"
    effect="تُفتح من جديد خلال سبعة أيام إذا ظهر ما يغيّرها."
    question="ماذا فعلنا؟"
    action="أغلقها"
  >
    {(errors) => (
      <SelectField
        label="كيف انتهت؟"
        name="outcome"
        required
        defaultValue=""
        error={errors.outcome}
      >
        <ChooseOption />
        {CLOSING_OUTCOMES.map((code) => (
          <option key={code} value={code}>
            {CASE_OUTCOMES[code]}
          </option>
        ))}
      </SelectField>
    )}
  </ChoiceDialog>
);

/** ماذا يحدث للمال بعد كل قرار */
const EFFECTS: Record<CaseDecision, string> = {
  company_bears: "يُسجل خسارة على الفرع، وتُغلق القضية.",
  employee_bears: "يصير ديناً على الموظف، وتُغلق القضية.",
  cash_found: "عُدّه أولاً. يدخل صندوقك، وتُغلق القضية.",
  approve_return: "بعد موافقتك يصرفه موظف نقد آخر من صندوقه.",
  cash_returned: "يخرج من صندوقك، وتُغلق القضية.",
  settle_absent: "كل ما عليه يصير نقصاً باسمه، ويُدفع للتجار حقهم.",
};

export function DecideDialog({ item, onClose }: Props) {
  const { id, decisions, value, heldByName } = item;
  const [only, ...more] = decisions;
  const [decision, setDecision] = useState(more.length === 0 ? only : undefined);
  const save = useSave((note: string | undefined) =>
    api(`/cases/${id}/decision`, { method: "POST", body: { decision, note } }),
  );
  return (
    <Dialog
      title={more.length === 0 && only ? CASE_DECISION_LABELS[only] : "القرار"}
      description={[heldByName, value !== null && `${formatNumber(value)} د.ع`]
        .filter(Boolean)
        .join("، ")}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event).note, { onSuccess: onClose })}
        className="grid gap-4"
      >
        {more.length > 0 && (
          <SelectField
            label="ماذا تقرر؟"
            value={decision ?? ""}
            onChange={(event) => setDecision(event.target.value as CaseDecision)}
            required
          >
            <ChooseOption />
            {decisions.map((code) => (
              <option key={code} value={code}>
                {CASE_DECISION_LABELS[code]}
              </option>
            ))}
          </SelectField>
        )}
        {decision && <Notice tone="neutral">{EFFECTS[decision]}</Notice>}
        <TextArea label="السبب" name="note" error={fieldErrors(save.error).note} />
        <FormActions save={save} label="أؤكد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
