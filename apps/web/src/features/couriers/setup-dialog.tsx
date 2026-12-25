"use client";

import type { CourierRow } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { CheckGroup, Dialog, FormActions, fieldErrors, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject, numberOrNull } from "@/lib/form";
import { areasQuery, useSave } from "@/lib/queries";

/** التوزيع يقترح المندوب من هنا: كم يحمل، وأي مناطق يعرف */
export function SetupDialog({
  courier,
  branchId,
  onClose,
}: {
  courier: CourierRow;
  branchId: number;
  onClose: () => void;
}) {
  const areas = (useQuery(areasQuery).data ?? []).filter((area) => area.branchId === branchId);
  const [chosen, setChosen] = useState(courier.areas.map(({ id }) => String(id)));
  const save = useSave((body: object) =>
    api(`/couriers/${courier.courierId}/setup`, { method: "PUT", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title={`حمولة ${courier.courierName} ومناطقه`} onClose={onClose}>
      <form
        onSubmit={(event) =>
          save.mutate(
            { load: numberOrNull(formObject(event).load), areaIds: chosen.map(Number) },
            { onSuccess: onClose },
          )
        }
        className="grid gap-4"
      >
        <TextField
          label="كم شحنة يحمل في اليوم؟"
          name="load"
          type="number"
          min={1}
          max={500}
          defaultValue={courier.ownLoad ?? ""}
          hint="الفارغ يتبع حمولة الفرع"
          error={errors.load}
        />
        <CheckGroup
          title="المناطق التي يعرفها"
          options={areas.map((area) => [String(area.id), area.name])}
          chosen={chosen}
          onChange={setChosen}
          error={errors.areaIds}
        />
        <FormActions save={save} label="حفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
