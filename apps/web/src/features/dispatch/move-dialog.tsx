"use client";

import type { DispatchArea } from "@dahab/shared";
import { useState } from "react";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { underText } from "@/features/couriers/main-courier";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { roomText } from "./room-text";

/** نقل بعض شحنات المنطقة من مندوب إلى آخر، أو إلغاء توزيعها */
export function MoveDialog({
  area: { areaId, areaName, planned, candidates },
  branchId,
  day,
  onClose,
}: {
  area: DispatchArea;
  branchId: number;
  day: string;
  onClose: () => void;
}) {
  const [from, setFrom] = useState(planned[0]?.courierId ?? "");
  const available = planned.find(({ courierId }) => courierId === from)?.count ?? 0;
  const save = useSave((body: object) => api("/dispatch/assign", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={`توزيع ${areaName}`} onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { courierId, count } = formObject(event);
          save.mutate(
            {
              branchId,
              day,
              areaId,
              fromCourierId: from,
              courierId: courierId || null,
              count: Number(count),
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4"
      >
        <SelectField
          label="من"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          error={errors.fromCourierId}
        >
          {planned.map(({ courierId, courierName, count }) => (
            <option key={courierId} value={courierId}>
              {courierName}، معه {formatNumber(count)}
            </option>
          ))}
        </SelectField>
        <SelectField label="إلى" name="courierId" error={errors.courierId}>
          {candidates
            .filter(({ courierId }) => courierId !== from)
            .map((candidate) => (
              <option key={candidate.courierId} value={candidate.courierId}>
                {[candidate.courierName, underText(candidate.mainName), roomText(candidate)]
                  .filter(Boolean)
                  .join("، ")}
              </option>
            ))}
          <option value="">بلا مندوب</option>
        </SelectField>
        <TextField
          key={from}
          label="كم شحنة؟"
          name="count"
          type="number"
          min={1}
          max={available}
          defaultValue={available}
          required
          error={errors.count}
        />
        <FormActions save={save} label="انقلها" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
