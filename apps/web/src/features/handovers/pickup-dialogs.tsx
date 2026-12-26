"use client";

import { type Merchant, type Pickup, pickupTimeText } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import { Dialog, FormActions, fieldErrors, SelectField, TextField } from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber, isoDate } from "@/lib/format";
import { merchantQuery, useSave } from "@/lib/queries";
import { CourierField } from "./courier-field";
import { PickupTimeField, pickupTimeOf } from "./pickup-time-field";

interface DialogProps {
  pickup: Pickup;
  onClose: () => void;
}
const aboutOf = (pickup: Pickup): string =>
  `${pickupTimeText(pickup, isoDate())}، الشحنات الجاهزة: ${formatNumber(pickup.count)}`;

export function AssignDialog({ pickup, onClose }: DialogProps) {
  const save = useSave((body: object) =>
    api(`/pickups/${pickup.id}/courier`, { method: "PUT", body }),
  );
  return (
    <Dialog
      title={`من يستلم من ${pickup.merchantName}؟`}
      description={aboutOf(pickup)}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <CourierField
          branchId={pickup.branchId}
          defaultValue={pickup.courierId}
          error={fieldErrors(save.error).courierId}
        />
        <FormActions save={save} label="أسنده إليه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function MoveDialog({ pickup, onClose }: DialogProps) {
  const save = useSave((body: object) =>
    api(`/pickups/${pickup.id}/time`, { method: "PUT", body }),
  );
  return (
    <Dialog
      title={`موعد آخر لـ${pickup.merchantName}`}
      description={`الآن: ${aboutOf(pickup)}. يظهر الموعد الجديد في تطبيق التاجر`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) =>
          save.mutate(pickupTimeOf(formObject(event).time), { onSuccess: onClose })
        }
        className="grid gap-4"
      >
        <PickupTimeField branchId={pickup.branchId} error={fieldErrors(save.error).day} />
        <FormActions save={save} label="غيّر الموعد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function CancelDialog({ pickup, onClose }: DialogProps) {
  const save = useSave(() => api(`/pickups/${pickup.id}/cancel`, { method: "POST" }));
  return (
    <Dialog
      title={`إلغاء طلب ${pickup.merchantName}`}
      description="لا يذهب إليه مندوب، وتبقى شحناته جاهزة عنده حتى يطلب من جديد"
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
      >
        <FormActions save={save} label="ألغِ الطلب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

/** تاجر اتصل بنا بدل أن يطلب من تطبيقه */
export function AskPickupDialog({ onClose }: { onClose: () => void }) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [merchant, setMerchant] = useState<Merchant>();
  const [storeId, setStoreId] = useState("");
  const full = useQuery({
    ...merchantQuery(merchant?.id ?? 0),
    enabled: merchant !== undefined,
  }).data;
  const stores = full?.stores.filter(({ isActive }) => isActive) ?? [];
  const store = stores.find(({ id }) => String(id) === storeId);
  const place = stores.length > 0 ? store : full;
  const save = useSave(({ time, note }: Record<string, string>) =>
    api("/pickups", {
      method: "POST",
      body: {
        ...{ requestId, merchantId: merchant?.id, storeId: store?.id ?? null },
        ...{ ...pickupTimeOf(time), note: note || null },
      },
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="طلب استلام" description="لتاجر اتصل بنا" onClose={onClose}>
      <form
        onSubmit={(event) => save.mutate(formObject(event), { onSuccess: onClose })}
        className="grid gap-4"
      >
        <MerchantPicker
          value={merchant}
          onChange={(next) => {
            setMerchant(next);
            setStoreId("");
          }}
          error={errors.merchantId}
        />
        {stores.length > 0 && (
          <SelectField
            label="من أي متجر؟"
            value={storeId}
            onChange={(event) => setStoreId(event.target.value)}
            required
            error={errors.storeId}
          >
            <ChooseOption />
            <NamedOptions items={stores} />
          </SelectField>
        )}
        {place && <PickupTimeField branchId={place.branchId} error={errors.day} />}
        <TextField label="ملاحظة للمندوب (اختياري)" name="note" error={errors.note} />
        <FormActions save={save} label="سجّل الطلب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
