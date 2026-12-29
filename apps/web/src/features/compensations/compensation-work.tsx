"use client";

import {
  COMPENSATION_BASES,
  COMPENSATION_REASONS,
  COMPENSATION_STATUSES,
  COMPENSATION_STEPS,
  type Compensation,
  type CompensationStep,
  isFeeReason,
} from "@dahab/shared";
import { useState } from "react";
import { LabelOptions } from "@/components/choices";
import {
  Badge,
  BigAmount,
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Lines,
  Notice,
  SelectField,
  TextArea,
  TextField,
  type Tone,
  WorkPanel,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { GOODS_BASES } from "./bases";

const TONES: Record<Compensation["status"], Tone> = {
  proposed: "warn",
  approved: "brand",
  objected: "warn",
  paid: "good",
  rejected: "neutral",
  taken_back: "neutral",
};

/** ماذا يحدث بعد كل خطوة */
const EFFECTS: Record<CompensationStep, string> = {
  approve: "يُعرض المبلغ على التاجر. إذا لم يجب ضمن المهلة دخل مستحقه وحده.",
  reject: "لا يُدفع شيء، ويصل التاجر السبب. له أن يعترض.",
  accept: "يدخل المبلغ مستحق التاجر فوراً، وتُغلق القضية.",
  object: "ما وافقنا عليه يدخل مستحقه الآن، وينظر في الفرق من لم يقرر قبله.",
  revise: "يحتاج موافقة جديدة، ولو وُوفق على المبلغ السابق.",
  take_back: "يُخصم المبلغ من مستحقه، وتعود إليه الشحنة كأي راجع.",
  keep: "يبقى المبلغ له، وتصير البضاعة للشركة.",
};
/** ما يُكتب مع القرار يصل التاجر كما هو */
const REASON_LABELS: Partial<Record<CompensationStep, string>> = {
  approve: "لماذا هذا المبلغ؟ يقرؤه التاجر في تطبيقه",
  reject: "لماذا نرفض؟ يقرؤه التاجر في تطبيقه",
};
const APPROVERS: Record<Compensation["neededScope"], string> = {
  branch: "مدير الفرع",
  region: "مدير الإقليم",
  company: "الإدارة العامة",
};
const MAIN: readonly CompensationStep[] = ["approve", "accept", "take_back"];

/** تعويض واحد: المبلغ وسببه ومن وافق، ثم ما يحق لصاحب الشاشة */
export function CompensationWork({ compensation }: { compensation: Compensation }) {
  const [asked, setAsked] = useState<CompensationStep>();
  const { amount, status, steps, merchantName, note } = compensation;
  const [first, second, ...others] = steps;
  const button = (step: CompensationStep, size: "main" | "normal") => (
    <Button
      key={step}
      size={size}
      variant={MAIN.includes(step) ? "gold" : "secondary"}
      onClick={() => setAsked(step)}
    >
      {step === "approve" ? `وافق على ${formatNumber(amount ?? 0)}` : COMPENSATION_STEPS[step]}
    </Button>
  );
  return (
    <WorkPanel
      readFirst
      actions={
        first && (
          <>
            {button(first, "main")}
            {second && button(second, "main")}
          </>
        )
      }
      more={others.length > 0 && others.map((step) => button(step, "normal"))}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <BigAmount label={`تعويض ${merchantName}${amount === null ? "" : " (د.ع)"}`}>
          {amount === null ? "بلا مبلغ بعد" : formatNumber(amount)}
        </BigAmount>
        <Badge tone={TONES[status]}>{COMPENSATION_STATUSES[status]}</Badge>
      </div>
      <Lines items={linesOf(compensation)} />
      <p className="text-base wrap-anywhere">{note}</p>
      {asked && (
        <StepDialog step={asked} compensation={compensation} onClose={() => setAsked(undefined)} />
      )}
    </WorkPanel>
  );
}

function linesOf(compensation: Compensation) {
  const { reason, basis, proposedByName, proposedAt, approvedBy, neededPeople, neededScope } =
    compensation;
  const { status, paidAmount, amount, payBy, round } = compensation;
  const lines: [string, string][] = [
    ["ما حدث", COMPENSATION_REASONS[reason]],
    ["كيف حُسب", COMPENSATION_BASES[basis]],
    ["اقترحه", `${proposedByName ?? "النظام"}، ${formatMoment(proposedAt)}`],
  ];
  if (approvedBy.length > 0) lines.push(["وافق", approvedBy.join("، ")]);
  if (status === "proposed" || status === "objected") {
    const approver = APPROVERS[neededScope];
    lines.push(["يوافق عليه", neededPeople > 1 ? `${approver}، شخصان` : approver]);
  }
  if (status === "approved" && payBy) lines.push(["يدخل مستحقه وحده", formatMoment(payBy)]);
  if (paidAmount > 0 && paidAmount !== amount) {
    lines.push(["دخل مستحقه", formatNumber(paidAmount)]);
  }
  if (round > 0) lines.push(["اعتراض التاجر", formatNumber(round)]);
  return lines;
}

function StepDialog({
  step,
  compensation: { id, merchantName, amount, reason, basis },
  onClose,
}: {
  step: CompensationStep;
  compensation: Compensation;
  onClose: () => void;
}) {
  const save = useSave((fields: Record<string, string>) =>
    api(`/compensations/${id}/steps`, {
      method: "POST",
      body: {
        step,
        note: fields.note,
        ...(step === "revise" && { basis: fields.basis, amount: Number(fields.amount || 0) }),
      },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={COMPENSATION_STEPS[step]}
      description={amount === null ? merchantName : `${merchantName}، ${formatNumber(amount)} د.ع`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <Notice tone="neutral">{EFFECTS[step]}</Notice>
        {step === "revise" && !isFeeReason(reason) && (
          <SelectField
            label="كيف حُسب المبلغ؟"
            name="basis"
            defaultValue={basis}
            error={errors.basis}
          >
            <LabelOptions labels={GOODS_BASES} />
          </SelectField>
        )}
        {step === "revise" && (
          <TextField
            label="المبلغ، د.ع"
            name="amount"
            type="number"
            inputMode="numeric"
            min={250}
            required
            dir="ltr"
            error={errors.amount}
          />
        )}
        <TextArea label={REASON_LABELS[step] ?? "السبب"} name="note" required error={errors.note} />
        <FormActions save={save} label="أؤكد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
