"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption, DestinationField } from "@/components/choices";
import {
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";

/** رحلة جديدة من هذا الفرع. تُفتح ثم يبدأ التحميل فيها بالمسح */
export function TripDialog({
  fromBranchId,
  toBranchId,
  onClose,
}: {
  fromBranchId: number;
  toBranchId?: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const drivers = (useQuery(courierRowsQuery(fromBranchId)).data ?? []).filter(
    ({ isActive, onLeave }) => isActive && !onLeave,
  );
  const [isRelay, setRelay] = useState(false);
  const save = useSave((body: object) => api<{ id: number }>("/trips", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="رحلة جديدة" onClose={onClose}>
      <form
        onSubmit={(event) => {
          const form = formObject(event);
          save.mutate(
            {
              fromBranchId,
              toBranchId: Number(form.toBranchId),
              driverId: form.driverId,
              vehicle: form.vehicle,
              expectedAt: `${form.expectedAt}:00+03:00`,
              isRelay,
            },
            { onSuccess: ({ id }) => router.push(`/trips/${id}`) },
          );
        }}
        className="grid gap-4"
      >
        <DestinationField from={fromBranchId} defaultValue={toBranchId} error={errors.toBranchId} />
        <SelectField
          label="السائق"
          name="driverId"
          defaultValue=""
          required
          error={errors.driverId}
        >
          <ChooseOption />
          {drivers.map(({ courierId, courierName }) => (
            <option key={courierId} value={courierId}>
              {courierName}
            </option>
          ))}
        </SelectField>
        <TextField
          label="متى تصل؟"
          name="expectedAt"
          type="datetime-local"
          required
          error={errors.expectedAt}
        />
        <TextField label="السيارة (اختياري)" name="vehicle" error={errors.vehicle} />
        <CheckLine checked={isRelay} onChange={setRelay}>
          تمر بهذا الفرع في طريقها إلى غيره، وتحمل شحناته أيضاً
        </CheckLine>
        <FormActions save={save} label="افتحها وابدأ التحميل" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
