"use client";

import type { Merchant } from "@dahab/shared";
import { useState } from "react";
import {
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { AmountField } from "@/features/openings/amount-dialog";
import { formObject } from "@/lib/form";
import { useMove } from "./use-move";

/** رصيد نُقل أكثر أو أقل مما يجب. ما ينقص حق التاجر لا يُنفذ بلا موافقته */
export function CorrectionDialog({ onClose }: { onClose: () => void }) {
  const [merchant, setMerchant] = useState<Merchant>();
  const [isLess, setLess] = useState(false);
  const save = useMove("correction");
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="تصحيح رصيد تاجر"
      description="يوافق عليه مدير الفرع، ثم الإدارة"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { amount, reason, paper } = formObject(event);
          const change = isLess ? -Number(amount) : Number(amount);
          save.mutate(
            { merchantId: merchant?.id ?? null, amount: change, reason, paper: paper || null },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4"
      >
        <MerchantPicker value={merchant} onChange={setMerchant} error={errors.merchantId} />
        <SelectField
          label="ماذا يتغير؟"
          value={String(isLess)}
          onChange={(event) => setLess(event.target.value === "true")}
        >
          <option value="false">نزيد ما له</option>
          <option value="true">ننقص ما له، أو نزيد ما عليه</option>
        </SelectField>
        <AmountField label="المبلغ، د.ع" name="amount" min={1} error={errors.amount} />
        <TextArea label="السبب" name="reason" required error={errors.reason} />
        <TextField
          label="رقم ورقة وقّعها التاجر (اختياري)"
          name="paper"
          error={errors.paper}
          hint={isLess ? "بلا ورقة ينتظر الطلب موافقته من تطبيقه" : undefined}
        />
        {isLess && <Notice tone="neutral">إذا رفض التاجر تُفتح قضية، وتقرر فيها الإدارة.</Notice>}
        <FormActions save={save} label="أرسله للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
