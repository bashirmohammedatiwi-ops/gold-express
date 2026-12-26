"use client";

import { ADVANCE_CONDITIONS, ADVANCE_STATUSES, type Advance } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ConditionList } from "@/components/condition-list";
import {
  Badge,
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  More,
  Panel,
  PanelTitle,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { balanceQuery, merchantAdvanceQuery } from "@/lib/money-queries";
import { useSave } from "@/lib/queries";
import { useAdvanceDecisions } from "./advance-decisions";
import { AdvanceEvents, AdvanceFacts, AdvanceNotices } from "./advance-facts";
import { Quote } from "./quote";

type Asked = "request" | "terms";

/** سلفة هذا التاجر: هل فُتحت له، وما المسموح، وأين وصلت. لا تظهر ما دامت الشركة مغلقتها */
export function MerchantAdvancePanel({ merchantId }: { merchantId: number }) {
  const data = useQuery(merchantAdvanceQuery(merchantId)).data;
  const [asked, setAsked] = useState<Asked>();
  if (!data?.isOpen) return null;
  const { current, ceiling, quote, conditions, canRequest, canSetTerms } = data;
  // من لا يفتحها ولا يطلبها لا يفيده أنها مغلقة
  if (ceiling === null && !current && !canSetTerms) return null;
  const close = () => setAsked(undefined);
  return (
    <Panel>
      <PanelTitle
        aside={
          <span className="flex flex-wrap gap-2.5">
            {canRequest && (
              <Button variant="secondary" onClick={() => setAsked("request")}>
                اطلب سلفة
              </Button>
            )}
            {canSetTerms && (
              <Button variant="secondary" onClick={() => setAsked("terms")}>
                {ceiling === null ? "افتحها له" : "غيّر حده"}
              </Button>
            )}
          </span>
        }
      >
        السلفة
      </PanelTitle>
      <div className="flex flex-col gap-3 px-5 pb-5">
        {current ? (
          <>
            <p className="flex flex-wrap items-center gap-2.5 text-base">
              {current.status === "open"
                ? `بقي عليه ${formatNumber(current.remaining)} من ${formatNumber(current.amount)}`
                : `سلفة ${formatNumber(current.amount)}`}
              <Badge tone="warn">{ADVANCE_STATUSES[current.status]}</Badge>
            </p>
            <AdvanceNotices item={current} />
            <Decisions item={current} />
            <More label="تفاصيلها وما حدث فيها">
              <AdvanceFacts item={current} />
              <AdvanceEvents id={current.id} />
            </More>
          </>
        ) : (
          <>
            <p className="text-base">
              {ceiling === null
                ? "لم تُفتح لهذا التاجر"
                : `مفتوحة له، بحد أعلى ${formatNumber(ceiling)}`}
            </p>
            {quote ? (
              <Quote quote={quote} most={ceiling}>
                <ConditionList conditions={conditions} labels={ADVANCE_CONDITIONS} />
              </Quote>
            ) : (
              <ConditionList conditions={conditions} labels={ADVANCE_CONDITIONS} />
            )}
          </>
        )}
      </div>
      {asked === "request" && (
        <RequestDialog
          merchantId={merchantId}
          most={quote && ceiling !== null ? Math.min(quote.ceiling, ceiling) : null}
          onClose={close}
        />
      )}
      {asked === "terms" && (
        <TermsDialog merchantId={merchantId} ceiling={ceiling} onClose={close} />
      )}
    </Panel>
  );
}

function Decisions({ item }: { item: Advance }) {
  const { main, more, dialog } = useAdvanceDecisions(item);
  return (
    <>
      {main && <div className="flex flex-wrap gap-2.5">{main}</div>}
      {more && <More label="أفعال أخرى">{more}</More>}
      {dialog}
    </>
  );
}

function RequestDialog({
  merchantId,
  most,
  onClose,
}: {
  merchantId: number;
  most: number | null;
  onClose: () => void;
}) {
  const ready = useQuery(balanceQuery(merchantId)).data?.available ?? 0;
  const save = useSave((form: Record<string, string>) =>
    api(`/merchants/${merchantId}/advance`, {
      method: "POST",
      body: { amount: Number(form.amount), note: form.note },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="طلب سلفة"
      description={
        ready > 0
          ? `له الآن ${formatNumber(ready)} جاهزة. اعرض عليه أن يستلمها أولاً`
          : "تقررها الإدارة العامة"
      }
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="المبلغ"
          {...(most === null ? {} : { hint: `المسموح الآن ${formatNumber(most)}` })}
          name="amount"
          type="number"
          inputMode="numeric"
          min={1000}
          dir="ltr"
          required
          defaultValue={most || ""}
          error={errors.amount}
        />
        <TextArea label="رأيك في التاجر" name="note" required error={errors.note} />
        <FormActions save={save} label="أرسل الطلب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function TermsDialog({
  merchantId,
  ceiling,
  onClose,
}: {
  merchantId: number;
  ceiling: number | null;
  onClose: () => void;
}) {
  const save = useSave((form: Record<string, string>) =>
    api(`/merchants/${merchantId}/advance`, {
      method: "PUT",
      body: { ceiling: form.ceiling ? Number(form.ceiling) : null, note: form.note },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="حد السلفة لهذا التاجر" description="لا يمس سلفة صُرفت له" onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <TextField
          label="أعلى سلفة"
          hint="اتركه فارغاً لتغلقها له"
          name="ceiling"
          type="number"
          inputMode="numeric"
          min={250}
          dir="ltr"
          defaultValue={ceiling ?? ""}
          error={errors.ceiling}
        />
        <TextArea label="السبب" name="note" required error={errors.note} />
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
