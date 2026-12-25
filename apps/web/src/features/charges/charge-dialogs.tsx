"use client";

import {
  CHARGE_STEPS,
  type Charge,
  type ChargeStep,
  instalmentCount,
  mostPerMonth,
} from "@dahab/shared";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Dialog, FormActions, fieldErrors, Notice, TextArea, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

interface Props {
  charge: Charge;
  isMine: boolean;
  onClose: () => void;
}
const pathOf = ({ id }: Charge) => `/charges/${id}/steps`;

export function ChargeStepDialog({ step, ...props }: Props & { step: ChargeStep }) {
  switch (step) {
    case "decide":
    case "review":
    case "rule":
      return <PlanDialog {...props} step={step} />;
    case "agree":
      return <AgreeDialog {...props} />;
    case "pay":
    case "deduct":
      return <PayDialog {...props} step={step} />;
    case "refund":
      return <RefundDialog {...props} />;
    default:
      return <WriteDialog {...props} step={step} />;
  }
}

const WRITES = {
  reply: {
    own: "ردّك على ما نُسب إليك",
    other: "ماذا قال أو كتب؟",
    action: "احفظ الرد",
  },
  object: {
    own: "على ماذا تعترض، وما دليلك؟",
    other: "على ماذا يعترض، وما دليله؟",
    action: "أرسل الاعتراض",
  },
  drop: { own: "السبب", other: "لماذا لا يتحمل شيئاً؟", action: "الشركة تتحمل" },
} as const;

const WriteDialog = ({ step, charge, isMine, onClose }: Props & { step: keyof typeof WRITES }) => (
  <NoteDialog
    path={pathOf(charge)}
    body={{ step }}
    title={CHARGE_STEPS[step]}
    description={charge.userName}
    label={isMine ? WRITES[step].own : WRITES[step].other}
    action={WRITES[step].action}
    onClose={onClose}
  />
);

/** القرار مبلغ وأقساط معاً، والموظف يوافق عليهما كما كُتبا */
function PlanDialog({ step, charge, onClose }: Props & { step: "decide" | "review" | "rule" }) {
  const [plan, setPlan] = useState({
    amount: String(charge.amount ?? charge.value),
    monthlyWage: String(charge.monthlyWage ?? ""),
    instalment: String(charge.instalment ?? ""),
  });
  const save = useSave((written: Record<string, string>) =>
    api(pathOf(charge), {
      method: "POST",
      body: {
        step,
        amount: Number(plan.amount),
        monthlyWage: Number(plan.monthlyWage),
        instalment: Number(plan.instalment),
        note: written.note,
        ...(step === "rule" ? { paper: written.paper } : {}),
      },
    }),
  );
  const errors = fieldErrors(save.error);
  const field = (name: keyof typeof plan, label: string, hint?: string) => (
    <TextField
      label={label}
      hint={hint}
      type="number"
      inputMode="numeric"
      min={250}
      required
      dir="ltr"
      value={plan[name]}
      onChange={(event) => setPlan({ ...plan, [name]: event.target.value })}
      error={errors[name]}
    />
  );
  const [amount, wage, instalment] = [plan.amount, plan.monthlyWage, plan.instalment].map(Number);
  const months = amount && instalment ? instalmentCount(amount, instalment) : 0;
  return (
    <Dialog title={CHARGE_STEPS[step]} description={charge.userName} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        {field("amount", "كم يتحمل، د.ع", `الخسارة كلها ${formatNumber(charge.value)}`)}
        {field("monthlyWage", "أجره في الشهر، د.ع", "راتبه مع عمولته في آخر شهر")}
        {field(
          "instalment",
          "القسط في الشهر، د.ع",
          wage ? `أقصى قسط له ${formatNumber(mostPerMonth(wage))}، خُمس أجره` : undefined,
        )}
        {months > 0 && (
          <Notice tone="neutral">
            {months === 1 ? "يسدده في شهر واحد" : `يسدده في ${formatNumber(months)} أشهر`}، بلا أي
            زيادة. لا يُخصم شيء قبل موافقته المكتوبة.
          </Notice>
        )}
        {step === "rule" && (
          <TextField label="رقم الحكم وتاريخه" name="paper" required error={errors.paper} />
        )}
        <TextArea label="السبب، كما سيقرؤه" name="note" required error={errors.note} />
        <FormActions save={save} label="أؤكد القرار" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function AgreeDialog({ charge, isMine, onClose }: Props) {
  const save = useSave((written: Record<string, string>) =>
    api(pathOf(charge), {
      method: "POST",
      body: { step: "agree", paper: written.paper ?? null },
    }),
  );
  const { amount, instalment } = charge;
  return (
    <Dialog title={CHARGE_STEPS.agree} description={charge.userName} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <Notice tone="neutral">
          {isMine ? "تسدد" : "يسدد"} {formatNumber(amount ?? 0)} د.ع، كل شهر{" "}
          {formatNumber(instalment ?? 0)} د.ع. بعدها لا اعتراض.
        </Notice>
        {!isMine && (
          <TextField
            label="رقم الورقة التي وقّعها"
            hint="نزّل ورقة الإجراء PDF ليوقّعها"
            name="paper"
            required
            error={fieldErrors(save.error).paper}
          />
        )}
        <FormActions
          save={save}
          label={isMine ? "أوافق على السداد" : "وافق ووقّع"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

function PayDialog({ step, charge, onClose }: Props & { step: "pay" | "deduct" }) {
  const { remaining, instalment, userName } = charge;
  const save = useSave((written: Record<string, string>) =>
    api(pathOf(charge), {
      method: "POST",
      body: { step, amount: Number(written.amount || 0), remaining },
    }),
  );
  return (
    <Dialog
      title={CHARGE_STEPS[step]}
      description={`${userName}، بقي عليه ${formatNumber(remaining)} د.ع`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="المبلغ، د.ع"
          name="amount"
          type="number"
          inputMode="numeric"
          min={250}
          max={remaining}
          defaultValue={Math.min(remaining, instalment ?? remaining)}
          required
          dir="ltr"
          error={fieldErrors(save.error).amount}
        />
        <Notice tone="neutral">
          {step === "pay"
            ? "عُدّه أولاً. يدخل صندوقك."
            : "ينقص من عمولته المستحقة، وضمن خُمس أجره في الشهر."}
        </Notice>
        <FormActions save={save} label="أؤكد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function RefundDialog({ charge, onClose }: Props) {
  const save = useSave(() => api(pathOf(charge), { method: "POST", body: { step: "refund" } }));
  return (
    <Dialog title={CHARGE_STEPS.refund} description={charge.userName} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        <Notice tone="neutral">
          يخرج من صندوقك {formatNumber(-charge.remaining)} د.ع، لأن الخسارة وُجدت بعد أن دفع.
        </Notice>
        <FormActions save={save} label="أعطيته المبلغ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
