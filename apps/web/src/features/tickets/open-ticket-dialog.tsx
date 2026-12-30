"use client";

import {
  type CasePerson,
  can,
  type Merchant,
  TICKET_ASKER_CODES,
  TICKET_ASKERS,
  TICKET_TOPIC_CODES,
  type TicketAsker,
  type TicketOpened,
  type TicketTopic,
  toLatinDigits,
  topicOf,
} from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import {
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
  Toggle,
} from "@/components/ui";
import { PersonPicker } from "@/features/cases/person-picker";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { api, isOffline, RequestError } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { forgetSaved } from "@/lib/unsaved";
import { CallContext, CallSummary } from "./call-summary";

export function OpenTicketButton() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  if (!can(me, "tickets.work") && !can(me, "cases.work")) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus aria-hidden className="size-4" />
        افتح طلباً من مكالمة
      </Button>
      {open && <OpenTicketDialog onClose={() => setOpen(false)} />}
    </>
  );
}

/** من صفحة الشحنة يأتي رقمها */
export function OpenTicketDialog({
  number: known = "",
  onClose,
}: {
  number?: string;
  onClose: () => void;
}) {
  const me = useMe();
  const scope = useTicketScope();
  if (!scope || (!can(me, "tickets.work") && !can(me, "cases.work"))) return null;
  return (
    <CallForm key={JSON.stringify([scope, known])} scope={scope} known={known} onClose={onClose} />
  );
}
function CallForm({
  scope,
  known,
  onClose,
}: {
  scope: string;
  known: string;
  onClose: () => void;
}) {
  const me = useMe();
  const client = useQueryClient();
  const [uncertain, setUncertain] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  const [asker, setAsker] = useState<TicketAsker>("merchant");
  const [topic, setTopic] = useState<TicketTopic>();
  const [number, setNumber] = useState(known);
  const [merchant, setMerchant] = useState<Merchant>();
  const [person, setPerson] = useState<CasePerson>();
  const save = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: (body: object) => api<TicketOpened>("/tickets", { method: "POST", body }),
    onError(error) {
      if (
        isOffline(error) ||
        (error instanceof RequestError && (error.status >= 500 || error.status === 408))
      )
        setUncertain(true);
    },
    onSuccess() {
      void client.invalidateQueries({ queryKey: ["tickets"] });
      void client.invalidateQueries({ queryKey: ["overview"] });
    },
  });
  const locked = uncertain || save.isPending;
  if (save.data) return <CallSummary ticket={save.data} onClose={onClose} />;
  const errors = fieldErrors(save.error);
  const restricted = asker === "merchant" && !can(me, "merchants.read");
  const needsShipment = restricted || !!(topic && topicOf(topic).needsShipment);
  const normalized = toLatinDigits(number.trim()).replace(/\s+/g, "");
  const isKnown = !!normalized;
  return (
    <Dialog
      title="افتح طلباً من مكالمة"
      description="سجّل التفاصيل لتحصل على رقم الطلب وموعد أول رد"
      dismissable={!locked}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const fields = formObject(event);
          if (locked || !topic) return;
          save.mutate(
            {
              requestId,
              expectedUserId: me.id,
              asker,
              topic,
              priority: null,
              number: normalized || null,
              merchantId: asker === "merchant" && !isKnown ? (merchant?.id ?? null) : null,
              name: asker === "customer" && !isKnown ? fields.name?.trim() || null : null,
              phone: fields.phone?.trim() || null,
              aboutId: topic === "complaint" ? (person?.id ?? null) : null,
              text: fields.text?.trim(),
            },
            { onSuccess: forgetSaved },
          );
        }}
        className="grid gap-4"
      >
        <fieldset disabled={locked} className="grid min-w-0 gap-4">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">من اتصل؟</legend>
            <div className="flex gap-2.5">
              {TICKET_ASKER_CODES.map((code) => (
                <Toggle
                  key={code}
                  pressed={asker === code}
                  onChange={() => {
                    if (asker !== code) {
                      setAsker(code);
                      setMerchant(undefined);
                    }
                  }}
                >
                  {TICKET_ASKERS[code]}
                </Toggle>
              ))}
            </div>
          </fieldset>
          <SelectField
            label="ماذا يريد؟"
            required
            value={topic ?? ""}
            onChange={(event) => {
              const next = (event.target.value as TicketTopic) || undefined;
              setTopic(next);
              setPerson(undefined);
              if (next && topicOf(next).needsShipment) setMerchant(undefined);
            }}
            error={errors.topic}
          >
            <ChooseOption />
            {TICKET_TOPIC_CODES.map((code) => (
              <option key={code} value={code}>
                {topicOf(code).label}
              </option>
            ))}
          </SelectField>
          <TextField
            label={needsShipment ? "رقم الشحنة" : "رقم الشحنة (إن كان عنها)"}
            value={number}
            onChange={(event) => {
              setNumber(event.target.value);
              setMerchant(undefined);
            }}
            readOnly={known !== ""}
            required={needsShipment}
            dir="ltr"
            inputMode="numeric"
            error={errors.number}
          />
          {asker === "merchant" && !isKnown && !needsShipment && (
            <MerchantPicker
              scope={scope}
              value={merchant}
              onChange={setMerchant}
              error={errors.merchantId}
            />
          )}
          {asker === "customer" && !isKnown && (
            <TextField label="اسمه" name="name" required error={errors.name} />
          )}
          <TextField
            label={asker === "customer" && !isKnown ? "هاتفه" : "هاتف آخر نعود إليه (اختياري)"}
            key={asker}
            name="phone"
            type="tel"
            dir="ltr"
            required={asker === "customer" && !isKnown}
            error={errors.phone}
          />
          {topic === "complaint" && (
            <PersonPicker
              label="على من؟ (إذا عُرف)"
              hint="لا تظهر له الشكوى. والتي على مدير تصل إلى الإدارة العامة"
              value={person}
              onChange={setPerson}
              error={errors.aboutId}
            />
          )}
          {restricted && !isKnown ? (
            <p className="text-sm">أدخل رقم الشحنة لربط الطلب بالتاجر. لا يتيح دورك تصفح التجار.</p>
          ) : (
            <CallContext asker={asker} topic={topic} known={isKnown} />
          )}
          <TextArea
            minLength={3}
            maxLength={1000}
            label="ماذا قال؟"
            hint="بكلامه. يقرؤها من يجيبه"
            name="text"
            required
            error={errors.text}
          />
        </fieldset>
        {uncertain ? (
          <div className="grid gap-2">
            <p role="alert" className="text-sm">
              لم نتأكد من تسجيل المكالمة. أعد إرسال الطلب نفسه لتفادي تسجيله مرتين.{" "}
              {save.error?.message}
            </p>
            <Button
              type="button"
              variant="gold"
              disabled={save.isPending}
              onClick={() => {
                if (save.variables && !save.isPending)
                  save.mutate(save.variables, { onSuccess: forgetSaved });
              }}
            >
              أعد إرسال الطلب نفسه
            </Button>
            <Button
              type="button"
              disabled={save.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    "قد يكون الطلب مسجلاً. أغلق النموذج وتحقق من قائمة الطلبات قبل تسجيله مجدداً؟",
                  )
                )
                  onClose();
              }}
            >
              أغلق وتحقق لاحقاً
            </Button>
          </div>
        ) : (
          <FormActions save={save} label="احفظ" {...(!locked && { onCancel: onClose })} />
        )}
      </form>
    </Dialog>
  );
}
