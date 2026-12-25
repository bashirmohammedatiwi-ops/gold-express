"use client";

import {
  type CaseDetail,
  COMPENSATION_BASES,
  COMPENSATION_REASON_CODES,
  COMPENSATION_REASONS,
  type CompensationBasis,
  type CompensationReason,
  isFeeReason,
  isTotalLoss,
  suggestFor,
} from "@dahab/shared";
import { useState } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import {
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextArea,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";

const { fee: _, ...GOODS_BASES } = COMPENSATION_BASES;

/** اقتراح تعويض. المبلغ يبدأ بما تقوله القاعدة، ويوافق عليه غير من اقترحه */
export function ProposeDialog({ item, onClose }: { item: CaseDetail; onClose: () => void }) {
  const { shipment } = item;
  const [reason, setReason] = useState<CompensationReason>();
  const [isMass, setIsMass] = useState(false);
  const save = useSave((fields: Record<string, string>) =>
    api(`/cases/${item.id}/compensations`, {
      method: "POST",
      body: { reason, basis: "fee", isMass, ...fields, amount: Number(fields.amount || 0) },
    }),
  );
  if (!shipment) return null;
  const errors = fieldErrors(save.error);
  const isLost = shipment.status === "lost";
  const start = reason && startOf(reason, shipment);
  return (
    <Dialog
      title="اقترح تعويضاً"
      description={`${shipment.merchantName}، شحنة مبلغها ${formatNumber(shipment.codAmount ?? 0)}`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <SelectField
          label="ما الذي حدث لها؟"
          hint={!isLost && "إذا ضاعت أو تلفت كلها، أعلن ذلك من صفحتها فيُطلب تعويضها وحده"}
          value={reason ?? ""}
          onChange={(event) => setReason(event.target.value as CompensationReason)}
          required
          error={errors.reason}
        >
          <ChooseOption />
          {COMPENSATION_REASON_CODES.filter((code) => isLost || !isTotalLoss(code)).map((code) => (
            <option key={code} value={code}>
              {COMPENSATION_REASONS[code]}
            </option>
          ))}
        </SelectField>
        {start && start.basis !== "fee" && (
          <SelectField
            key={reason}
            label="كيف حُسب المبلغ؟"
            name="basis"
            defaultValue={start.basis}
            error={errors.basis}
          >
            <LabelOptions labels={GOODS_BASES} />
          </SelectField>
        )}
        {start && (
          <TextField
            key={`amount ${reason}`}
            label="المبلغ، د.ع"
            name="amount"
            type="number"
            inputMode="numeric"
            min={250}
            defaultValue={start.amount ?? ""}
            required
            dir="ltr"
            error={errors.amount}
          />
        )}
        <TextArea
          label="الدليل"
          hint="ما الذي يثبت ما حدث والمبلغ"
          name="note"
          required
          error={errors.note}
        />
        <CheckLine checked={isMass} onChange={setIsMass}>
          حادث واحد أصاب عدة شحنات
        </CheckLine>
        <FormActions save={save} label="أرسله للموافقة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** أول ما يظهر في النموذج لكل سبب */
function startOf(
  reason: CompensationReason,
  shipment: NonNullable<CaseDetail["shipment"]>,
): { basis: CompensationBasis; amount: number | null } {
  if (isFeeReason(reason)) return { basis: "fee", amount: shipment.fee };
  if (!isTotalLoss(reason)) return { basis: "agreed", amount: null };
  return suggestFor({ ...shipment, codAmount: shipment.codAmount ?? 0 }, reason === "lost_return");
}
