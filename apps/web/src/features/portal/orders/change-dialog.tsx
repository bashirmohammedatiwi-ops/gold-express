"use client";

import { inOrderWords, type OwnShipment } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  AmountField,
  Button,
  DateField,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Notice,
  TextArea,
  TextField,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OwnerCodeField, useOwnerCode } from "../owner-code";
import { codeSourceQuery, useCan } from "../queries";
import { CHANGE_NAMES, type Changeable, optionFor } from "./changes";
import { MoneyLines, MoneyWarning } from "./money-lines";

/** يغيّر شيئاً واحداً في طلب صار عندنا، ويقول من يؤكده قبل أن يُرسل */
export const ChangeDialog = (props: DialogProps) =>
  props.kind === "amount" ? (
    <AmountDialog {...props} />
  ) : (
    <OtherDialog {...props} kind={props.kind} />
  );

interface DialogProps {
  order: OwnShipment;
  kind: Changeable;
  onClose: () => void;
}

function AmountDialog({ order, onClose }: DialogProps) {
  const approves = useCan("amount.approve");
  const [text, setText] = useState("");
  const [requestId] = useState(() => crypto.randomUUID());
  const amount = text === "" ? null : Number(text);
  const save = useSave(() => send(`/shipments/${order.number}/amount`, { requestId, amount }));
  return (
    <Dialog
      title="المبلغ الجديد"
      description={`الآن ${order.codAmount === 0 ? "مدفوع" : formatMoney(order.codAmount)}. اكتب 0 إذا دفع لك الزبون.`}
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
      >
        <AmountField
          label="كم يدفع الزبون؟ (د.ع)"
          name="amount"
          min={0}
          required
          value={text}
          onChange={(event) => setText(event.target.value)}
          error={fieldErrors(save.error).amount}
          hint="ومعه أجرة التوصيل"
        />
        {amount !== null && order.fee !== null && (
          <>
            <MoneyLines paid={amount} fee={order.fee} />
            <MoneyWarning paid={amount} fee={order.fee} />
          </>
        )}
        {!approves && <Notice tone="neutral">يتغير بعد أن يوافق مديرك أو صاحب الحساب.</Notice>}
        <FormActions
          save={save}
          label={approves ? "غيّر المبلغ" : "اطلب الموافقة"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

/** ما يحمي الطلب الغالي: رمز يصل هاتف صاحب الحساب. ومن لا يصله يقرر له موظف عندنا */
function OtherDialog({
  order,
  kind,
  onClose,
}: DialogProps & { kind: Exclude<Changeable, "amount"> }) {
  const option = optionFor(order, kind);
  const [requestId] = useState(() => crypto.randomUUID());
  const [value, setValue] = useState(
    kind === "address" ? order.address : kind === "note" ? (order.notes ?? "") : "",
  );
  const needsCode = option?.way === "owner_code";
  const isByPassword = useQuery(codeSourceQuery).data?.from === "password";
  const code = useOwnerCode(`/shipments/${order.number}/change-code`);
  const save = useSave((sent: { code?: string; toStaff?: boolean }) =>
    send(`/shipments/${order.number}/changes`, {
      ...{ requestId, kind, value: value.trim(), reason: null },
      ...sent,
    }),
  );
  const errors = fieldErrors(save.error);
  const isAsking = needsCode && !code.data;
  return (
    <Dialog title={`تغيير: ${CHANGE_NAMES[kind]}`} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const fields = formObject(event);
          if (isAsking) code.mutate();
          else save.mutate(fields.code ? { code: fields.code } : {}, { onSuccess: onClose });
        }}
      >
        <NewValue
          order={order}
          kind={kind}
          value={value}
          onChange={setValue}
          error={errors.value ?? errors.postponedTo}
        />
        {option?.why && <Notice tone="warn">{inOrderWords(option.why)}</Notice>}
        {code.data && <OwnerCodeField sent={code.data} error={errors.code} />}
        <FormError error={code.error} />
        {needsCode && (
          <Button
            variant="quiet"
            disabled={value.trim() === "" || save.isPending}
            onClick={() => save.mutate({ toStaff: true }, { onSuccess: onClose })}
          >
            {isByPassword ? "ليقرر موظف عندكم" : "لا يصلني الرمز، ليقرر موظف عندكم"}
          </Button>
        )}
        <FormActions
          save={{ error: save.error, isPending: save.isPending || code.isPending }}
          label={
            isAsking
              ? isByPassword
                ? "أؤكده بكلمة السر"
                : "أؤكده برمز"
              : option?.way === "staff"
                ? "اطلب التغيير"
                : "غيّره"
          }
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

function NewValue({
  order,
  kind,
  value,
  onChange,
  error,
}: {
  order: OwnShipment;
  kind: Exclude<Changeable, "amount">;
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
}) {
  const field = {
    name: "value",
    value,
    required: true,
    error,
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  if (kind === "date") {
    return (
      <DateField
        label="الموعد الجديد"
        {...field}
        min={order.dates.from}
        max={order.dates.until ?? undefined}
      />
    );
  }
  if (kind === "note") return <TextArea label="ماذا يعرف المندوب؟" rows={3} {...field} />;
  if (kind === "address") {
    return (
      <TextField
        label="أقرب نقطة دالة"
        hint={`داخل ${order.areaName ?? "المنطقة نفسها"}. منطقة أخرى يراجعها موظف`}
        {...field}
      />
    );
  }
  return <TextField label="الرقم الجديد" type="tel" dir="ltr" {...field} />;
}
