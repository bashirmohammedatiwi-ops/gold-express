"use client";

import type { CourierPay, CourierRow } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CheckLine, Dialog, FormActions, fieldErrors, ListState, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { courierPayQuery } from "@/lib/money-queries";
import { useSave } from "@/lib/queries";

/** أجر المندوب عن كل تسليم. يسري على ما يُسلَّم بعده */
export function PayDialog({ courier, onClose }: { courier: CourierRow; onClose: () => void }) {
  const query = useQuery(courierPayQuery(courier.courierId));
  return (
    <Dialog title={`أجر ${courier.courierName}`} onClose={onClose}>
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
  const [takesAtClosing, setTakesAtClosing] = useState(pay.takesAtClosing);
  const save = useSave((commission: number | null) =>
    api(`/couriers/${courierId}/pay`, { method: "PUT", body: { commission, takesAtClosing } }),
  );
  return (
    <form
      onSubmit={(event) =>
        save.mutate(numberOrNull(formObject(event).commission), { onSuccess: onClose })
      }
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
      <FormActions save={save} label="حفظ" onCancel={onClose} />
    </form>
  );
}
