"use client";

import type { Advance, AdvanceAction } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import {
  BigAmount,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { advanceQuery, balanceQuery } from "@/lib/money-queries";
import { useSave } from "@/lib/queries";

interface Words {
  title: (item: Advance) => string;
  description: string;
  action: string;
  /** سؤال السبب، إن لزم */
  note?: string;
}
const WORDS: Record<AdvanceAction, Words> = {
  approve: {
    title: ({ merchantName }) => `سلفة ${merchantName}`,
    description: "يصرفها محاسب الفرع. ويُحسب السقف من جديد لحظة الصرف",
    action: "أوافق",
  },
  reject: {
    title: () => "رفض السلفة",
    description: "يُعلم التاجر بالسبب. ويستطيع الفرع أن يطلب غيرها",
    action: "ارفضها",
    note: "السبب",
  },
  pay: {
    title: ({ merchantName }) => `تسليم سلفة ${merchantName}`,
    description: "يوقّع التاجر أولاً: المبلغ، وما يُخصم من شحناته، وأن الباقي دين عليه ولو رجعت",
    action: "سلّمتها",
  },
  repay: {
    title: () => "تسديد نقداً",
    description: "يدخل المبلغ صندوقك",
    action: "استلمته",
  },
  repay_ready: {
    title: () => "تسديد من ماله الجاهز",
    description: "بطلب من التاجر. ينقص ما يستطيع سحبه بهذا المبلغ",
    action: "سدد",
  },
  write_off: {
    title: () => "شطب الباقي",
    description: "يصير الباقي خسارة على الشركة، ولا رجعة فيه",
    action: "اشطبه",
    note: "لماذا لا يُسترد؟",
  },
};

/** خطوة واحدة في السلفة. الأرقام المعروضة تُرسل معها، فلا يُسجل شيء على رقم تغيّر */
export function AdvanceStepDialog({
  action,
  item,
  onClose,
}: {
  action: AdvanceAction;
  item: Advance;
  onClose: () => void;
}) {
  const { title, description, action: label, note } = WORDS[action];
  const payable = useQuery({ ...advanceQuery(item.id), enabled: action === "pay" }).data?.payable;
  const save = useSave((form: Record<string, string>) =>
    api(`/advances/${item.id}/steps`, {
      method: "POST",
      body: {
        ...form,
        step: action,
        amount: action === "pay" ? payable : Number(form.amount),
        remaining: item.remaining,
      },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={title(item)} description={description} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        {action === "pay" && <PayFields payable={payable} approved={item.amount} errors={errors} />}
        {action === "write_off" && (
          <BigAmount label="يُشطب">{formatNumber(item.remaining)}</BigAmount>
        )}
        {(action === "approve" || action === "repay") && (
          <AmountField
            initial={action === "approve" ? item.amount : item.remaining}
            error={errors.amount}
          />
        )}
        {action === "repay_ready" && <ReadyField item={item} error={errors.amount} />}
        {(note || action === "approve") && (
          <TextArea
            label={note ?? "ملاحظة"}
            name="note"
            required={note !== undefined}
            error={errors.note}
          />
        )}
        <FormActions save={save} label={label} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function AmountField({
  initial,
  hint,
  error,
}: {
  initial: number;
  hint?: string;
  error: string | undefined;
}) {
  return (
    <TextField
      label="المبلغ"
      {...(hint ? { hint } : {})}
      name="amount"
      type="number"
      inputMode="numeric"
      min={250}
      dir="ltr"
      required
      defaultValue={initial || ""}
      error={error}
    />
  );
}

function ReadyField({ item, error }: { item: Advance; error: string | undefined }) {
  const balance = useQuery(balanceQuery(item.merchantId)).data;
  if (!balance) return null;
  return (
    <AmountField
      initial={Math.min(balance.available, item.remaining)}
      hint={`له الآن ${formatNumber(balance.available)} جاهزة، وبقي عليه ${formatNumber(item.remaining)}`}
      error={error}
    />
  );
}

function PayFields({
  payable,
  approved,
  errors,
}: {
  payable: number | null | undefined;
  approved: number;
  errors: Record<string, string>;
}) {
  if (payable === undefined || payable === null) return null;
  return (
    <>
      <BigAmount label="سلّم للتاجر">{formatNumber(payable)}</BigAmount>
      {payable === 0 && <Notice tone="bad">لا يسمح سقف التاجر بصرفها الآن.</Notice>}
      {payable > 0 && payable < approved && (
        <Notice tone="warn">
          وافقت الإدارة على {formatNumber(approved)}، ونزل السقف بعدها. يوقّع التاجر على المبلغ
          الجديد.
        </Notice>
      )}
      <TextField
        label="رقم السند الموقّع"
        name="paper"
        required
        maxLength={100}
        error={errors.paper}
      />
      <TextField
        label="من استلم المبلغ؟"
        name="receiverName"
        required
        maxLength={100}
        error={errors.receiverName}
      />
    </>
  );
}
