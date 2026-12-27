"use client";

import type { CourierPay, CourierRow } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CheckLine, Dialog, FormActions, fieldErrors, ListState, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { courierPayQuery } from "@/lib/money-queries";
import { useMe, useSave } from "@/lib/queries";

/** أجر المندوب عن كل تسليم، ويسري على ما يُسلَّم بعده. وكم نقداً يحمل */
export function PayDialog({ courier, onClose }: { courier: CourierRow; onClose: () => void }) {
  const query = useQuery(courierPayQuery(courier.courierId));
  return (
    <Dialog title={`أجر ${courier.courierName} وحد نقده`} onClose={onClose}>
      {query.data ? (
        <PayForm courierId={courier.courierId} pay={query.data} onClose={onClose} />
      ) : (
        <ListState query={query} empty={false} emptyText="" />
      )}
    </Dialog>
  );
}

function PayForm({
  courierId,
  pay,
  onClose,
}: {
  courierId: string;
  pay: CourierPay;
  onClose: () => void;
}) {
  const me = useMe();
  const [takesAtClosing, setTakesAtClosing] = useState(pay.takesAtClosing);
  const save = useSave((input: { commission: number | null; cashLimit: number | null }) =>
    api(`/couriers/${courierId}/pay`, { method: "PUT", body: { ...input, takesAtClosing } }),
  );
  return (
    <form
      onSubmit={(event) => {
        const { commission, cashLimit } = formObject(event);
        const input = { commission: numberOrNull(commission), cashLimit: numberOrNull(cashLimit) };
        save.mutate(input, { onSuccess: onClose });
      }}
      className="grid gap-4"
    >
      <TextField
        label="عمولته عن كل تسليم"
        name="commission"
        type="number"
        inputMode="numeric"
        min={0}
        dir="ltr"
        defaultValue={pay.commission ?? ""}
        placeholder={formatNumber(pay.branchCommission)}
        hint={`الفارغ يتبع الفرع: ${formatNumber(pay.branchCommission)}. اكتب 0 لمن يعمل براتب`}
        error={fieldErrors(save.error).commission}
      />
      <CheckLine checked={takesAtClosing} onChange={setTakesAtClosing}>
        يأخذها من نقده عند الإقفال
      </CheckLine>
      <TextField
        label="حد نقده"
        name="cashLimit"
        type="number"
        inputMode="numeric"
        min={0}
        dir="ltr"
        defaultValue={pay.cashLimit ?? ""}
        placeholder={formatNumber(pay.branchCashLimit)}
        hint={
          me.isMoving
            ? `ابدأ بالنصف، ${formatNumber(pay.branchCashLimit / 2)}، لأنه يحمل نقد النظامين`
            : `لا يُوزع عليه فوقه. الفارغ يتبع الفرع: ${formatNumber(pay.branchCashLimit)}`
        }
        error={fieldErrors(save.error).cashLimit}
      />
      <FormActions save={save} label="حفظ" onCancel={onClose} />
    </form>
  );
}
