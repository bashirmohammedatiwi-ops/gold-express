"use client";

import { PAYOUT_REFUSALS, type PayoutAction, type PayoutDetail } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { NoteDialog } from "@/components/note-dialog";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";

type Asked = Exclude<PayoutAction, "review" | "approve">;
interface StepProps {
  payout: PayoutDetail;
  onDone: () => void;
}

/** الخطوة التالية زر ذهبي واحد، وما يوقفها بجانبه */
export function PayoutActions({ payout, onDone }: StepProps) {
  const { id, actions } = payout;
  const [asked, setAsked] = useState<Asked>();
  const expectedUserId = useMe().id;
  const save = useSave((step: string) =>
    api(`/payouts/${id}/${step}`, { expectedUserId, method: "POST" }),
  );
  const amount = formatNumber(payout.amount);
  const has = (action: PayoutAction) => actions.includes(action);
  const now = (step: string, label: string) => (
    <Button
      size="main"
      variant="gold"
      busy={save.isPending}
      onClick={() => save.mutate(step, { onSuccess: onDone })}
    >
      {label}
    </Button>
  );
  const ask = (action: Asked, label: string, variant: "gold" | "secondary" = "secondary") =>
    has(action) && (
      <Button size="main" variant={variant} onClick={() => setAsked(action)}>
        {label}
      </Button>
    );
  return (
    <>
      <FormError error={save.error} />
      {has("review") && now("review", "سليم، أرسله للموافقة")}
      {has("approve") && now("approve", `وافق على دفع ${amount}`)}
      {ask("hand_over", `سلّمت ${amount}`, "gold")}
      {ask("send", `أرسل ${amount} إليه`, "gold")}
      {ask("confirm", "وصل التاجر", "gold")}
      {ask("bring_back", "عاد إلى الصندوق")}
      {ask("reject", has("review") ? "فيه خطأ" : "ارفض")}
      {!has("reject") && ask("cancel", "ألغِ الدفعة")}
      {asked && (
        <Asking
          action={asked}
          payout={payout}
          onDone={() => {
            setAsked(undefined);
            onDone();
          }}
          onClose={() => setAsked(undefined)}
        />
      )}
    </>
  );
}

function Asking({ action, ...props }: StepProps & { action: Asked; onClose: () => void }) {
  const expectedUserId = useMe().id;
  const { payout, onDone, onClose } = props;
  switch (action) {
    case "hand_over":
      return <ReceiverDialog {...props} step="hand-over" title="تسليم الدفعة" action="سلّمتها" />;
    case "confirm":
      return <ReceiverDialog {...props} step="confirm" title="تأكيد الوصول" action="أؤكد" />;
    case "send":
      return <CarrierDialog {...props} />;
    case "reject":
      return <RejectDialog {...props} />;
    case "bring_back":
      return (
        <NoteDialog
          expectedUserId={expectedUserId}
          path={`/payouts/${payout.id}/bring-back`}
          title="عودة المبلغ إلى الصندوق"
          description={`عدّه أولاً: ${formatNumber(payout.amount)}`}
          label="لماذا لم يُسلَّم؟"
          action="عاد كاملاً"
          onDone={onDone}
          onClose={onClose}
        />
      );
    case "cancel":
      return (
        <NoteDialog
          expectedUserId={expectedUserId}
          path={`/payouts/${payout.id}/cancel`}
          title="إلغاء الدفعة"
          description="ترجع شحناتها جاهزة للدفع، ويرى التاجر السبب"
          label="السبب"
          action="ألغِها"
          onDone={onDone}
          onClose={onClose}
        />
      );
  }
}

type DialogProps = StepProps & { onClose: () => void };

function ReceiverDialog({
  payout,
  step,
  title,
  action,
  onDone,
  onClose,
}: DialogProps & { step: string; title: string; action: string }) {
  const expectedUserId = useMe().id;
  const save = useSave((body: object) =>
    api(`/payouts/${payout.id}/${step}`, { expectedUserId, method: "POST", body }),
  );
  const error = fieldErrors(save.error).receiverName;
  return (
    <Dialog
      title={title}
      description={`${payout.merchantName}، ${formatNumber(payout.amount)}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onDone })}
        className="grid gap-4"
      >
        {payout.receivers.length > 0 ? (
          <SelectField
            label="من استلم المبلغ؟"
            hint="سجلهم التاجر. طابق الاسم مع هويته"
            name="receiverName"
            required
            defaultValue=""
            error={error}
          >
            <ChooseOption />
            {payout.receivers.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
        ) : (
          <TextField
            label="من استلم المبلغ؟"
            hint="الاسم كما في هويته"
            name="receiverName"
            required
            error={error}
          />
        )}
        <FormActions save={save} label={action} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function CarrierDialog({ payout, onDone, onClose }: DialogProps) {
  const couriers = useQuery(courierRowsQuery(payout.branchId)).data ?? [];
  const expectedUserId = useMe().id;
  const save = useSave((body: object) =>
    api(`/payouts/${payout.id}/send`, { expectedUserId, method: "POST", body }),
  );
  return (
    <Dialog
      title="إرسال الدفعة"
      description="يبقى المبلغ باسمه، منفصلاً عن نقد شحناته، حتى يصل التاجر"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onDone })}
        className="grid gap-4"
      >
        <SelectField
          key={couriers.length}
          label="من يحمله؟"
          name="carrierId"
          required
          defaultValue=""
          error={fieldErrors(save.error).carrierId}
        >
          <ChooseOption />
          {couriers
            .filter(({ isActive, onLeave }) => isActive && !onLeave)
            .map(({ courierId, courierName }) => (
              <option key={courierId} value={courierId}>
                {courierName}
              </option>
            ))}
        </SelectField>
        <FormActions
          save={save}
          label={`سلّمته ${formatNumber(payout.amount)}`}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

function RejectDialog({ payout, onDone, onClose }: DialogProps) {
  const expectedUserId = useMe().id;
  const save = useSave((body: object) =>
    api(`/payouts/${payout.id}/reject`, { expectedUserId, method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="رفض الدفعة"
      description="ترجع شحناتها جاهزة للدفع، ويرى التاجر السبب. نقص النقد ليس سبباً للرفض"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onDone })}
        className="grid gap-4"
      >
        <SelectField label="السبب" name="refusal" required defaultValue="" error={errors.refusal}>
          <ChooseOption />
          <LabelOptions labels={PAYOUT_REFUSALS} />
        </SelectField>
        <TextArea label="توضيح (اختياري)" name="note" error={errors.note} />
        <FormActions save={save} label="ارفضها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
