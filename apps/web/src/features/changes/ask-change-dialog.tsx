"use client";

import {
  CHANGES,
  type ChangeKind,
  type ChangeOption,
  type ShipmentChanges,
  TICKET_ASKER_CODES,
  TICKET_ASKERS,
  type TicketAsker,
} from "@dahab/shared";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import {
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextArea,
  TextField,
  Toggle,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** تغيير يطلبه التاجر أو الزبون. ما لا يُنفذ الآن يقول سببه، وما يحتاج قراراً يطلب ما تأكدت منه */
export function AskChangeDialog({
  number,
  changes: { options, dates },
  onClose,
}: {
  number: string;
  changes: ShipmentChanges;
  onClose: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [asker, setAsker] = useState<TicketAsker>("merchant");
  const [kind, setKind] = useState<ChangeKind>();
  const option = options.find((one) => one.kind === kind);
  const save = useSave(({ value, reason }: Record<string, string>) =>
    api(`/shipments/${number}/changes`, {
      method: "POST",
      body: { requestId, asker, kind, value: value ?? null, reason: reason || null },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="طلب تغيير" description={`الشحنة ${number}`} onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">من طلبه؟</legend>
          <div className="flex gap-2.5">
            {TICKET_ASKER_CODES.map((code) => (
              <Toggle key={code} pressed={asker === code} onChange={() => setAsker(code)}>
                {TICKET_ASKERS[code]}
              </Toggle>
            ))}
          </div>
        </fieldset>
        <SelectField
          label="ماذا يتغير؟"
          required
          value={kind ?? ""}
          onChange={(event) => setKind(event.target.value as ChangeKind)}
          error={errors.kind}
        >
          <ChooseOption />
          {options.map((one) => (
            <option key={one.kind} value={one.kind}>
              {CHANGES[one.kind]}
            </option>
          ))}
        </SelectField>
        {option?.why && <Notice tone={option.allow === "no" ? "bad" : "warn"}>{option.why}</Notice>}
        {option && option.allow !== "no" && (
          <>
            <Value key={option.kind} option={option} dates={dates} error={errors.value} />
            {(option.allow === "decision" || option.kind === "cancel") && (
              <TextArea
                label={option.kind === "cancel" ? "سبب الإلغاء" : "ما الذي تأكدت منه، ومع من؟"}
                name="reason"
                required
                error={errors.reason}
              />
            )}
          </>
        )}
        {option?.allow === "no" ? null : (
          <FormActions save={save} label={actionOf(option)} onCancel={onClose} />
        )}
      </form>
    </Dialog>
  );
}

const actionOf = (option: ChangeOption | undefined): string => {
  if (option?.kind !== "cancel") return "غيّرها";
  return option.allow === "direct" ? "ألغِ الشحنة" : "أعدها إلى التاجر";
};

function Value({
  option: { kind, current },
  dates,
  error,
}: {
  option: ChangeOption;
  dates: ShipmentChanges["dates"];
  error: string | undefined;
}) {
  const field = { name: "value", required: true, error };
  switch (kind) {
    case "date":
      return (
        <TextField
          {...field}
          label="الموعد الجديد"
          type="date"
          min={dates.from}
          max={dates.until ?? undefined}
          hint={dates.until ? `آخر موعد ${formatDate(dates.until)}` : undefined}
        />
      );
    case "address":
      return (
        <TextArea
          {...field}
          label="العنوان الجديد"
          hint="داخل المنطقة نفسها. إذا تغيرت المنطقة عدّل البيانات من صفحة الشحنة، لأن الأجرة قد تتغير"
          defaultValue={current ?? ""}
        />
      );
    case "phone":
    case "phone2":
      return (
        <TextField
          {...field}
          label="الرقم الجديد"
          type="tel"
          dir="ltr"
          hint={current ? `الآن ${current}` : undefined}
        />
      );
    case "note":
      return <TextArea {...field} label="الملاحظة" defaultValue={current ?? ""} />;
    case "cancel":
      return null;
  }
}
