"use client";

import {
  CASE_DECISION_LABELS,
  CASE_KIND_LABELS,
  CASE_OUTCOMES,
  CASE_STEPS,
  type CaseDecision,
  type CaseDetail,
  type CaseKind,
  type CaseStep,
  CLOSING_OUTCOMES,
  mayBePartial,
  WAITING_FOR,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { ChoiceNoteDialog, NoteDialog } from "@/components/note-dialog";
import {
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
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
    body={{
      step,
      expectedUserId: useMe().id,
      expectedEventId: item.events.at(-1)?.id ?? null,
      expectedIsMine: item.isMine,
    }}
    title={CASE_STEPS[step]}
    description={titleOf(item)}
    label={QUESTIONS[step]}
    action="احفظ"
    onClose={onClose}
  />
);

const ChoiceDialog = ({
  item,
  step,
  ...rest
}: Props & { step: CaseStep } & Omit<ComponentProps<typeof ChoiceNoteDialog>, Fixed>) => (
  <ChoiceNoteDialog
    path={`/cases/${item.id}/steps`}
    body={{
      step,
      expectedUserId: useMe().id,
      expectedEventId: item.events.at(-1)?.id ?? null,
      expectedIsMine: item.isMine,
    }}
    title={CASE_STEPS[step]}
    description={titleOf(item)}
    {...rest}
  />
);
type Fixed = "path" | "body" | "title" | "description";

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
  const scope = useTicketScope();
  const base = caseColleaguesQuery(props.item.id);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled: !!scope });
  const people = scope && query.isSuccess ? query.data : [];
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
  carrier_bears:
    "تُسجل سُلّمت كلها: للتاجر حقه كاملاً، وعلى شركة التوصيل مبلغها كله. القطع الباقية لها، فلا ترجع.",
  not_delivered: "تبقى بعهدة شركة التوصيل وتكمل طريقها، ولا يتحرك مال.",
  company_bears: "يُسجل خسارة على الفرع، وتُغلق القضية.",
  cash_found: "عُدّه أولاً. يدخل صندوقك، وتُغلق القضية.",
  approve_return: "بعد موافقتك يصرفه موظف نقد آخر من صندوقه.",
  cash_returned: "يخرج من صندوقك، وتُغلق القضية.",
  settle_absent: "كل ما عليه يصير نقصاً باسمه، ويُدفع للتجار حقهم.",
  never_collected: "يسقط من نقص المندوب، وما زاد عنه يُستعاد من عمولة هذه الشحنة.",
  kept_goods: "يصير المبلغ للشركة، مقابل البضاعة التي بقيت عنده. وتُغلق القضية.",
  covers_debt: "يُسدد بها ما على المندوب، بعد أن وافق كتابةً.",
  unclaimed: "يصير المبلغ للشركة. وإذا ظهر من دفعه يُعاد إليه.",
  payer_found: "يعود المبلغ أمانة، وتُفتح القضية ليوافق المدير على إعادته.",
};

/** نتحمل نحن ما قبضته شركة التوصيل ناقصاً: التاجر يأخذ حقه في الحالين */
const effectOf = (decision: CaseDecision, kind: CaseKind): string =>
  decision === "company_bears" && kind === "carrier_partial"
    ? "تُسجل سُلّمت كلها: للتاجر حقه كاملاً، وعلى شركة التوصيل ما قبضته، والفرق خسارة علينا."
    : EFFECTS[decision];

export function DecideDialog({ item, onClose }: Props) {
  const { id, kind, decisions, value, heldByName } = item;
  const [only, ...more] = decisions;
  const [decision, setDecision] = useState(more.length === 0 ? only : undefined);
  const isPartial = decision !== undefined && mayBePartial(decision);
  const save = useSave(({ note, amount, paper = null }: Record<string, string | null>) =>
    api(`/cases/${id}/decision`, {
      method: "POST",
      body: { decision, note, paper, ...(isPartial && { amount: Number(amount) }) },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={more.length === 0 && only ? CASE_DECISION_LABELS[only] : "القرار"}
      description={[heldByName, value !== null && `${formatNumber(value)} د.ع`]
        .filter(Boolean)
        .join("، ")}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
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
        {decision && <Notice tone="neutral">{effectOf(decision, kind)}</Notice>}
        {isPartial && (
          <TextField
            label="كم منها، د.ع"
            name="amount"
            type="number"
            inputMode="numeric"
            min={250}
            max={value ?? undefined}
            defaultValue={value ?? ""}
            required
            dir="ltr"
            error={errors.amount}
          />
        )}
        {decision === "covers_debt" && (
          <TextField
            label="رقم الورقة التي وقّعها المندوب"
            name="paper"
            required
            error={errors.paper}
          />
        )}
        <TextArea label="السبب" name="note" error={errors.note} />
        <FormActions save={save} label="أؤكد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
