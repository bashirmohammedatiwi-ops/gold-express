"use client";

import {
  fieldsFor,
  fillText,
  MESSAGE_FIELDS,
  type MessageField,
  type MessageTemplate,
  MOMENTS,
  smsParts,
  textProblem,
} from "@dahab/shared";
import { useRef, useState } from "react";
import { Button, CheckLine, Dialog, FormActions, fieldErrors, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { PhoneBubble } from "./phone-bubble";
import { costText } from "./phone-state";

/** يكتب النص ويرى تحته ما يقرؤه الزبون. الحقول أزرار، فلا يحفظها أحد */
export function TemplateDialog({
  template: { moment, ...saved },
  price,
  onClose,
}: {
  template: MessageTemplate;
  price: number | null;
  onClose: () => void;
}) {
  const [text, setText] = useState(saved.text);
  const [isOn, setOn] = useState(saved.isOn);
  const form = useRef<HTMLFormElement>(null);
  const save = useSave((body: object) =>
    api(`/messages/templates/${moment}`, { method: "PUT", body }),
  );
  const problem = text === "" ? undefined : (textProblem(moment, text) ?? undefined);
  const parts = smsParts(fillText(text, MESSAGE_FIELDS));
  const cost = costText(parts * 1000, price);
  const put = (field: MessageField) => {
    const area = form.current?.querySelector("textarea");
    const at = area?.selectionStart ?? text.length;
    setText(`${text.slice(0, at)}{${field}}${text.slice(area?.selectionEnd ?? at)}`);
    area?.focus();
  };
  return (
    <Dialog
      title={MOMENTS[moment].label}
      description="رسالة واحدة عن هذه الحال في اليوم، وتسقط إذا تغيّرت الحال قبل إرسالها"
      onClose={onClose}
    >
      <form
        ref={form}
        className="grid gap-4"
        onSubmit={(event) => {
          formObject(event);
          save.mutate({ text, isOn }, { onSuccess: onClose });
        }}
      >
        <CheckLine checked={isOn} onChange={setOn}>
          أرسلها إلى الزبون
        </CheckLine>
        <TextArea
          label="النص"
          name="text"
          rows={4}
          required
          maxLength={300}
          value={text}
          onChange={(event) => setText(event.target.value)}
          hint="لا يُكتب فيها مبلغ ولا عنوان، فالهاتف قد يكون بيد غيره"
          error={problem ?? fieldErrors(save.error).text}
        />
        <div>
          <p className="font-semibold">أضف إلى النص</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {fieldsFor(moment).map((field) => (
              <Button key={field} variant="secondary" onClick={() => put(field)}>
                {field}
              </Button>
            ))}
          </div>
        </div>
        {!problem && text && (
          <PhoneBubble
            text={fillText(text, MESSAGE_FIELDS)}
            note={`أجزاؤها: ${formatNumber(parts)}${cost ? `، وكل ألف رسالة ${cost}` : ""}`}
          />
        )}
        {!text.includes("{رابط المتابعة}") && (
          <p className="text-muted">بلا رابط المتابعة لا يجد الزبون أين يوقف رسائلنا.</p>
        )}
        <FormActions save={save} label="احفظ الرسالة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
