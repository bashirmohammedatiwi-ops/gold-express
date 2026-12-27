"use client";

import {
  CARRIER_MEANINGS,
  CARRIER_POSTPONE_DAYS,
  type CarrierMeaning,
  type CarrierParcel,
  type CarrierRecorded,
  FAILURE_REASONS,
} from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import {
  AmountField,
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Notice,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { formatNumber, isoDate } from "@/lib/format";
import { useSave } from "@/lib/queries";

/** «وصلت مخزنها» و«تنقلها» لا تغيّر شيئاً عندنا، فلا يُسأل عنها من يسجل بيده */
const { ignored: _, received: __, moving: ___, ...SAID } = CARRIER_MEANINGS;

export function CarrierResultDialog({
  carrierId,
  parcel,
  onClose,
}: {
  carrierId: number;
  parcel: CarrierParcel;
  onClose: () => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [meaning, setMeaning] = useState<CarrierMeaning>();
  const save = useSave((body: object) =>
    api<CarrierRecorded>(`/carriers/${carrierId}/results`, { method: "POST", body }),
  );
  const errors = fieldErrors(save.error);
  if (save.data?.asksMerchant) {
    return (
      <Dialog title="بقي جواب التاجر" description={parcel.number} onClose={onClose}>
        <p>
          حفظنا ما قالته الشركة، ولم تُسجل مسلّمة. صار سؤال التاجر مهمة في «المتابعة»: إذا وافق يُسجل
          القسم، وإذا رفض تُفتح قضية.
        </p>
        <Button variant="gold" size="main" onClick={onClose}>
          حسناً
        </Button>
      </Dialog>
    );
  }
  return (
    <Dialog
      title={`ماذا قالت عن ${parcel.number}؟`}
      description={[parcel.recipientName, parcel.areaName].filter(Boolean).join("، ")}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const { reason, postponedTo, amount, note } = formObject(event);
          save.mutate(
            {
              ...{ requestId, number: parcel.number, meaning, reason: reason ?? null },
              ...{
                postponedTo: postponedTo || null,
                amount: numberOrNull(amount),
                note: note ?? "",
              },
            },
            { onSuccess: ({ asksMerchant }) => !asksMerchant && onClose() },
          );
        }}
        className="grid gap-4"
      >
        <SelectField
          label="ماذا حدث؟"
          name="meaning"
          required
          value={meaning ?? ""}
          onChange={(event) => setMeaning(event.target.value as CarrierMeaning)}
          error={errors.meaning}
        >
          <ChooseOption />
          <LabelOptions labels={SAID} />
        </SelectField>
        {meaning === "failed" && (
          <SelectField label="السبب" name="reason" defaultValue="" required error={errors.reason}>
            <ChooseOption />
            <LabelOptions labels={FAILURE_REASONS} />
          </SelectField>
        )}
        {meaning === "postponed" && (
          <TextField
            label="إلى يوم"
            name="postponedTo"
            type="date"
            min={isoDate(1)}
            max={isoDate(CARRIER_POSTPONE_DAYS)}
            required
            error={errors.postponedTo}
          />
        )}
        {meaning === "partial" && (
          <Notice tone="neutral">
            لا تُسجل مسلّمة قبل أن يوافق التاجر على المبلغ وما يرجع. ما يرجع يبقى بعهدة الشركة برقم
            الشحنة نفسه وبعده R1 حتى يصل المخزن.
          </Notice>
        )}
        {(meaning === "delivered" || meaning === "partial") && (
          <AmountField
            label="كم قبضت؟"
            name="amount"
            min={0}
            hint={`المبلغ عندنا ${formatNumber(parcel.codAmount)}. إذا اختلف يوقف هذا السطر وحده حتى يُحسم.`}
            error={errors.amount}
          />
        )}
        <TextArea label="من قالها، وماذا قال (اختياري)" name="note" error={errors.note} />
        <FormActions save={save} label="سجّل ما قالته" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
