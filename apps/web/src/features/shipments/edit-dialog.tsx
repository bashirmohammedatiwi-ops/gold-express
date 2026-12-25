"use client";

import type { Phones, Shipment } from "@dahab/shared";
import { useState } from "react";
import { Dialog, FormActions, fieldErrors } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { AreaChangeFields, areaChangeOf } from "./area-change-fields";
import { ParcelFields } from "./parcel-fields";
import { RecipientFields } from "./recipient-fields";
import { parcelOf, recipientOf } from "./shipment-input";

export function EditDialog({
  shipment,
  phones,
  onClose,
}: {
  shipment: Shipment;
  phones: Phones | undefined;
  onClose: () => void;
}) {
  const everything = shipment.editable === "all";
  const [areaId, setAreaId] = useState(shipment.areaId);
  // تحديد منطقة لشحنة بلا منطقة ليس تغييراً، فلا يحتاج سبباً
  const movesArea = shipment.areaId !== null && areaId !== shipment.areaId;
  const save = useSave((body: object) =>
    api(`/shipments/${shipment.number}`, { method: "PATCH", body }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={everything ? "تعديل الشحنة" : "تعديل العنوان والزبون"}
      description="كل تغيير يبقى في سجل الشحنة باسمك"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          const fields = formObject(event);
          save.mutate(
            {
              ...recipientOf(fields),
              ...(everything ? parcelOf(fields) : {}),
              ...(movesArea ? { areaChange: areaChangeOf(fields) } : {}),
            },
            { onSuccess: onClose },
          );
        }}
        className="grid gap-4 sm:grid-cols-2"
      >
        <RecipientFields
          shipment={shipment}
          phones={phones}
          errors={errors}
          sender={{ merchantId: shipment.merchantId, storeId: shipment.storeId }}
          onAreaChange={setAreaId}
        />
        {movesArea && <AreaChangeFields errors={errors} />}
        {everything && (
          <ParcelFields shipment={shipment} allowOpen={shipment.allowOpen} errors={errors} />
        )}
        <FormActions save={save} label="حفظ التعديل" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
