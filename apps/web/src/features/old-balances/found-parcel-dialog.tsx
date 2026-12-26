"use client";

import { type Merchant, WAS_PAID } from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import {
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { AmountField } from "@/features/openings/amount-dialog";
import { formObject } from "@/lib/form";
import { LabelFields, labelOf } from "./label-fields";
import { useMove } from "./use-move";

/** قطعة وُجدت بعد النقل ولم يذكرها أي ملف */
export function FoundParcelDialog({
  branchId,
  onClose,
}: {
  branchId: number;
  onClose: () => void;
}) {
  const [merchant, setMerchant] = useState<Merchant>();
  const save = useMove("shipment");
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title="شحنة ليست في الملف"
      description="تدخل المخزن برقمها القديم بعد موافقة المدير والإدارة، وبعد أن يقول التاجر إنها له"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const fields = formObject(event);
          const { oldNumber, cash, fee, wasPaid, evidence, paper } = fields;
          const money = { cash: Number(cash), fee: Number(fee), wasPaid, evidence };
          save.mutate(
            {
              ...{ merchantId: merchant?.id ?? null, branchId, paper: paper || null },
              shipment: { ...labelOf(fields), ...money, oldNumber },
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4"
      >
        <TextField
          label="الرقم القديم على ملصقها"
          name="oldNumber"
          dir="ltr"
          required
          error={errors["shipment.oldNumber"] ?? errors.oldNumber}
        />
        <MerchantPicker value={merchant} onChange={setMerchant} error={errors.merchantId} />
        <LabelFields merchantId={merchant?.id ?? null} errors={errors} />
        <div className="grid grid-cols-2 gap-4">
          <AmountField label="مبلغها، د.ع" name="cash" min={0} error={errors["shipment.cash"]} />
          <AmountField
            label="أجرتها في القديم، د.ع"
            name="fee"
            min={0}
            error={errors["shipment.fee"] ?? errors.fee}
          />
        </div>
        <SelectField
          label="هل دُفع ثمنها للتاجر؟"
          name="wasPaid"
          required
          defaultValue=""
          hint="إذا لا يوجد ما يثبت يقف مالها عند التسليم حتى تقرر الإدارة"
          error={errors["shipment.wasPaid"]}
        >
          <ChooseOption />
          <LabelOptions labels={WAS_PAID} />
        </SelectField>
        <TextArea
          label="من أين عرفت هذا؟"
          name="evidence"
          required
          error={errors["shipment.evidence"]}
        />
        <TextField
          label="رقم ورقة وقّعها التاجر (اختياري)"
          name="paper"
          hint="بلا ورقة ننتظر جوابه من تطبيقه"
          error={errors.paper}
        />
        <FormActions save={save} label="أرسلها للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
