"use client";

import { LabelOptions } from "@/components/choices";
import { Dialog, FormActions, SelectField, TextField } from "@/components/ui";
import { formObject } from "@/lib/form";

const REASONS = {
  "الملصق ممزق": "الملصق ممزق",
  "الملصق ممسوح": "الملصق ممسوح",
  "بلا ملصق": "بلا ملصق",
  "الماسح معطل": "الماسح معطل",
};

/** كتابة الرقم بدل مسحه. السبب يبقى في السجل باسم من كتب */
export function TypedCodeDialog({
  code,
  onScan,
  onClose,
}: {
  code: string;
  onScan: (code: string, reason: string) => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="كتابة الرقم" description="تُسجل مكتوبة باليد مع سببها" onClose={onClose}>
      <form
        onSubmit={(event) => {
          const form = formObject(event);
          onScan(form.code ?? "", form.reason ?? "");
          onClose();
        }}
        className="grid gap-4"
      >
        <TextField
          label="رقم الشحنة أو الكيس"
          name="code"
          dir="ltr"
          autoFocus
          required
          autoComplete="off"
          defaultValue={code}
        />
        <SelectField label="لماذا لم يُمسح؟" name="reason" required>
          <LabelOptions labels={REASONS} />
        </SelectField>
        <FormActions save={{ error: null, isPending: false }} label="سجّلها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
