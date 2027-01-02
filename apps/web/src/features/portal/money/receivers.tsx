"use client";

import { MOST_RECEIVERS, type OwnMoney, PAYOUT_METHODS, type PayoutMethod } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Notice,
  Panel,
  PanelTitle,
  TextField,
} from "@/components/ui";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OwnerCodeField, useOwnerCode } from "../owner-code";
import { codeSourceQuery, useCan } from "../queries";
import { wayText } from "./withdrawal";

const PLACES = Array.from({ length: MOST_RECEIVERS }, (_, index) => `receiver${index}`);

/** من يستلم المال وكيف. يغيّره صاحب الحساب وحده، برمز جديد */
export function Receivers({ money }: { money: OwnMoney }) {
  const isOwner = useCan("account.own");
  const [isEditing, setEditing] = useState(false);
  const { method, receivers, waiting } = money.destination;
  return (
    <Panel>
      <PanelTitle
        aside={
          isOwner && (
            <Button variant="quiet" onClick={() => setEditing(true)}>
              {receivers.length === 0 ? "سجّل اسماً" : "غيّره"}
            </Button>
          )
        }
      >
        من يستلم مالك
      </PanelTitle>
      <div className="grid gap-2 px-5 pb-5">
        <p>
          {wayText(method, money.branchName)}
          {receivers.length > 0
            ? `، باسم ${receivers.join("، أو ")}.`
            : "، لمن يحضر باسمه في هويته."}
        </p>
        {receivers.length === 0 && isOwner && (
          <p className="text-muted">سجّل من يستلم، فلا نعطيه لغيره.</p>
        )}
        {waiting && (
          <Notice tone="warn">
            ينتظر موافقتنا: {waiting.receivers.join("، أو ")}. نتصل بك أولاً على رقم عقدك.
          </Notice>
        )}
      </div>
      {isEditing && <ReceiversDialog money={money} onClose={() => setEditing(false)} />}
    </Panel>
  );
}

function ReceiversDialog({ money, onClose }: { money: OwnMoney; onClose: () => void }) {
  const [method, setMethod] = useState<PayoutMethod>(money.destination.method);
  const isByPassword = useQuery(codeSourceQuery).data?.from === "password";
  const code = useOwnerCode();
  const save = useSave((body: object) => send("/payout-destination", body, "PUT"));
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="كيف تستلم مالك؟" onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!code.data) return code.mutate();
          const fields = new FormData(event.currentTarget);
          const receivers = PLACES.map((name) => String(fields.get(name) ?? "").trim()).filter(
            Boolean,
          );
          save.mutate({ method, receivers, code: fields.get("code") }, { onSuccess: onClose });
        }}
      >
        <RadioCards
          title="كيف؟"
          name="method"
          options={PAYOUT_METHODS.map((value) => ({
            value,
            label: wayText(value, money.branchName),
          }))}
          chosen={method}
          onChoose={setMethod}
          error={errors.method}
        />
        {PLACES.map((name, index) => (
          <TextField
            key={name}
            name={name}
            label={index === 0 ? "اسم من يستلم، كما في هويته" : "أو اسم آخر (اختياري)"}
            defaultValue={money.destination.receivers[index] ?? ""}
            required={index === 0}
            minLength={5}
            error={errors[`receivers.${index}`] ?? (index === 0 ? errors.receivers : undefined)}
          />
        ))}
        <Notice tone="warn">
          {isByPassword ? "لحمايتك نطلب كلمة سرك" : "لحمايتك نطلب رمزاً من هاتفك"}، ثم لا يخرج مال
          حتى نتأكد أن التغيير منك.
        </Notice>
        {code.data && <OwnerCodeField sent={code.data} error={errors.code} />}
        <FormError error={code.error} />
        <FormActions
          save={{ error: save.error, isPending: save.isPending || code.isPending }}
          label={code.data ? "احفظ" : isByPassword ? "التالي" : "أرسل لي الرمز"}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
