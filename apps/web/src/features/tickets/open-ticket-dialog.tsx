"use client";

import {
  type CasePerson,
  can,
  type Merchant,
  TICKET_ASKER_CODES,
  TICKET_ASKERS,
  TICKET_PRIORITIES,
  TICKET_TOPIC_CODES,
  type TicketAsker,
  type TicketOpened,
  type TicketTopic,
  topicOf,
} from "@dahab/shared";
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
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";

/** من صفحة الشحنة يأتي رقمها */
export function OpenTicketButton({ number }: { number?: string }) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  if (!can(me, "tickets.work") && !can(me, "cases.work")) return null;
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Plus aria-hidden className="size-4" />
        افتح طلباً من مكالمة
      </Button>
      {open && <OpenTicketDialog number={number ?? ""} onClose={() => setOpen(false)} />}
    </>
  );
}

function OpenTicketDialog({ number: known, onClose }: { number: string; onClose: () => void }) {
  const me = useMe();
  const [requestId] = useState(() => crypto.randomUUID());
  const [asker, setAsker] = useState<TicketAsker>("merchant");
  const [topic, setTopic] = useState<TicketTopic>();
  const [number, setNumber] = useState(known);
  const [merchant, setMerchant] = useState<Merchant>();
  const [person, setPerson] = useState<CasePerson>();
  const save = useSave((fields: Record<string, string>) =>
    api<TicketOpened>("/tickets", {
      method: "POST",
      body: {
        requestId,
        asker,
        topic,
        priority: null,
        number: number.trim() || null,
        merchantId: asker === "merchant" ? (merchant?.id ?? null) : null,
        name: fields.name || null,
        phone: fields.phone || null,
        aboutId: topic === "complaint" ? (person?.id ?? null) : null,
        text: fields.text,
      },
    }),
  );
  if (save.data) return <Opened ticket={save.data} onClose={onClose} />;
  const errors = fieldErrors(save.error);
  const needsShipment = topic !== undefined && topicOf(topic).needsShipment === true;
  // الشحنة تكفي لمعرفة صاحبها، وهاتفه يُكتب إذا اتصل من غيره
  const isKnown = number.trim() !== "";
  return (
    <Dialog title="افتح طلباً من مكالمة" description="تصل من يجيب عنها، ولها موعد" onClose={onClose}>
      <form onSubmit={(event) => save.mutate(formObject(event))} className="grid gap-4">
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">من اتصل؟</legend>
          <div className="flex gap-2.5">
            {TICKET_ASKER_CODES.map((code) => (
              <Toggle key={code} pressed={asker === code} onChange={() => setAsker(code)}>
                {TICKET_ASKERS[code]}
              </Toggle>
            ))}
          </div>
        </fieldset>
        <SelectField
          label="ماذا يريد؟"
          required
          value={topic ?? ""}
          onChange={(event) => setTopic(event.target.value as TicketTopic)}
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
          onChange={(event) => setNumber(event.target.value)}
          readOnly={known !== ""}
          required={needsShipment}
          dir="ltr"
          inputMode="numeric"
          error={errors.number}
        />
        {asker === "merchant" && !isKnown && can(me, "merchants.read") && (
          <MerchantPicker value={merchant} onChange={setMerchant} error={errors.merchantId} />
        )}
        {asker === "customer" && !isKnown && (
          <TextField label="اسمه" name="name" required error={errors.name} />
        )}
        <TextField
          label={asker === "customer" && !isKnown ? "هاتفه" : "هاتف آخر نعود إليه (اختياري)"}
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
        <TextArea
          label="ماذا قال؟"
          hint="بكلامه. يقرؤها من يجيبه"
          name="text"
          required
          error={errors.text}
        />
        <FormActions save={save} label="احفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** يُقال لصاحبها قبل أن تنتهي المكالمة */
const Opened = ({ ticket, onClose }: { ticket: TicketOpened; onClose: () => void }) => (
  <Dialog title={`سُجلت برقم ${ticket.id}`} onClose={onClose}>
    <div className="grid gap-4">
      <p className="text-lg">
        قل له: رقم طلبك <b className="tabular-nums">{ticket.id}</b>، ونرد عليك قبل{" "}
        <b>{formatMoment(ticket.respondBy)}</b>.
      </p>
      {ticket.priority !== "normal" && (
        <p className="text-muted">أولويتها: {TICKET_PRIORITIES[ticket.priority].label}.</p>
      )}
      <Button variant="gold" size="main" onClick={onClose}>
        تم
      </Button>
    </div>
  </Dialog>
);
