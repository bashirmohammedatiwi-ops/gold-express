"use client";

import { EXPENSE_CATEGORIES, firstExpenseDay } from "@dahab/shared";
import { BranchField, ChooseOption, LabelOptions } from "@/components/choices";
import {
  DateField,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { isoDate } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";

/** مصروف جديد. يوافق عليه غير من كتبه، ثم يُدفع من الصندوق */
export function ExpenseDialog({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const save = useSave(({ branchId, amount, ...rest }: Record<string, string>) =>
    api("/expenses", {
      method: "POST",
      body: { ...rest, branchId: me.branchId ?? numberOrNull(branchId), amount: Number(amount) },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="مصروف جديد" description="يوافق عليه غيرك، ثم تدفعه من صندوقك" onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4 sm:grid-cols-2"
      >
        {me.branchId === null && (
          <BranchField
            every={me.scope === "company" ? "الإدارة العامة" : undefined}
            error={errors.branchId}
          />
        )}
        <SelectField label="البند" name="category" required defaultValue="" error={errors.category}>
          <ChooseOption />
          <LabelOptions labels={EXPENSE_CATEGORIES} />
        </SelectField>
        <TextField
          label="المبلغ"
          name="amount"
          type="number"
          inputMode="numeric"
          min={1}
          dir="ltr"
          required
          error={errors.amount}
        />
        <DateField
          label="يوم المصروف"
          name="spentOn"
          hint="كما في وصله، لا يوم إدخاله"
          defaultValue={isoDate()}
          min={firstExpenseDay()}
          max={isoDate()}
          required
          error={errors.spentOn}
        />
        <TextField label="رقم الوصل (اختياري)" name="receipt" error={errors.receipt} />
        <div className="sm:col-span-2">
          <TextArea label="على ماذا صُرف؟" name="description" required error={errors.description} />
        </div>
        <FormActions save={save} label="أرسله للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
