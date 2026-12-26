"use client";

import { usesOldSystem } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NamedOptions } from "@/components/choices";
import {
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { AmountField } from "@/features/openings/amount-dialog";
import { formObject, numberOrNull } from "@/lib/form";
import { branchesQuery, useMe } from "@/lib/queries";
import { useMove } from "./use-move";

/** نقد عند الإدارة من قبل النظام الجديد، أو جاءها من فرع لم ينتقل بعد، أو خرج إليه */
export function OfficeCashDialog({ onClose }: { onClose: () => void }) {
  const me = useMe();
  const [isOut, setOut] = useState(false);
  const branches = (useQuery(branchesQuery).data ?? []).filter((one) => usesOldSystem(one.stage));
  const save = useMove("office");
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="نقد الإدارة العامة"
      description="توافق عليه الإدارة قبل أن يدخل الدفتر"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { amount, account, fromBranchId, reason, paper } = formObject(event);
          save.mutate(
            {
              ...{ account, reason, paper, fromBranchId: numberOrNull(fromBranchId) },
              amount: isOut ? -Number(amount) : Number(amount),
              userId: account === "cash_box" ? me.id : null,
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4"
      >
        <SelectField label="أين النقد؟" name="account" error={errors.account ?? errors.userId}>
          <option value="bank">في المصرف</option>
          <option value="cash_box">في صندوقي</option>
        </SelectField>
        <SelectField
          label="الاتجاه"
          value={String(isOut)}
          onChange={(event) => setOut(event.target.value === "true")}
        >
          <option value="false">عندنا، أو وصل إلينا</option>
          <option value="true">خرج منا</option>
        </SelectField>
        <SelectField
          key={branches.length}
          label="مع أي فرع؟"
          name="fromBranchId"
          defaultValue=""
          hint="الفرع الذي انتقل يرسل نقده من شاشة التوريد"
          error={errors.fromBranchId}
        >
          <option value="">لا فرع، كان عند الإدارة من البداية</option>
          <NamedOptions items={branches} />
        </SelectField>
        <AmountField label="المبلغ، د.ع" name="amount" min={1} error={errors.amount} />
        <TextArea label="من أين هو؟" name="reason" required error={errors.reason} />
        <TextField label="رقم الورقة أو كشف المصرف" name="paper" required error={errors.paper} />
        <FormActions save={save} label="أرسله للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
