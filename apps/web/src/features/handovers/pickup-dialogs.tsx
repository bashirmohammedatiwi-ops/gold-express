"use client";

import { type Merchant, type Pickup, pickupTimeText } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption, NamedOptions } from "@/components/choices";
import {
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  SelectField,
  TextField,
} from "@/components/ui";
import { MerchantPicker } from "@/features/merchants/merchant-picker";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber, isoDate } from "@/lib/format";
import { merchantQuery, useMe, useSave } from "@/lib/queries";

import { usePickupCourier, usePickupTime } from "./pickup-time-field";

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
  const { field, courierId } = usePickupCourier(
    pickup.branchId,
    pickup.courierId,
    fieldErrors(save.error).courierId,
    pickup.day,
  );
  return (
    <Dialog
      title={`من يستلم من ${pickup.merchantName}؟`}
      description={aboutOf(pickup)}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (courierId && !save.isPending) save.mutate({ courierId }, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        {field}
        <FormActions disabled={!courierId} save={save} label="أسنده إليه" onCancel={onClose} />
      </form>
    </Dialog>
  );
}

export function MoveDialog({ pickup, onClose }: DialogProps) {
  const save = useSave((body: object) =>
    api(`/pickups/${pickup.id}/time`, { method: "PUT", body }),
  );
  const { field, time } = usePickupTime(
    pickup.branchId,
    String(pickup.id),
    fieldErrors(save.error).day,
  );
  return (
    <Dialog
      title={`موعد آخر لـ${pickup.merchantName}`}
      description={`الآن: ${aboutOf(pickup)}. يظهر الموعد الجديد في تطبيق التاجر`}
      onClose={onClose}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (time && !save.isPending) save.mutate(time, { onSuccess: onClose });
        }}
        className="grid gap-4"
      >
        {field}
        <FormActions disabled={!time} save={save} label="غيّر الموعد" onCancel={onClose} />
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
  const me = useMe();
  const query = useQuery({
    ...merchantQuery(merchant?.id ?? 0),
    enabled: !!merchant,
    retry: false,
    refetchOnMount: "always",
  });
  const full =
    merchant && query.isSuccess && !query.isPlaceholderData && query.data.id === merchant.id
      ? query.data
      : undefined;
  const active = full?.stores.filter((s) => s.isActive) ?? [];
  const stores = active.filter((s) => s.branchId === me.branchId);
  const store = stores.find((s) => String(s.id) === storeId);
  const place = full?.isActive ? (active.length || storeId ? store : full) : undefined;
  const allowed = place && me.branchId === place.branchId;
  const save = useSave((body: object) => api("/pickups", { method: "POST", body }));
  const { field, time } = usePickupTime(
    allowed ? place.branchId : undefined,
    JSON.stringify([merchant?.id, storeId]),
    fieldErrors(save.error).day,
  );
  const ready = !!time && allowed && !query.isFetching && !save.isPending;
  const errors = fieldErrors(save.error);
  return (
    <Dialog title="طلب استلام" description="لتاجر اتصل بنا" onClose={onClose}>
      <form
        onSubmit={(event) => {
          const { note } = formObject(event);
          if (ready && merchant && time)
            save.mutate(
              {
                requestId,
                merchantId: merchant.id,
                storeId: store?.id ?? null,
                ...time,
                note: note || null,
              },
              { onSuccess: onClose },
            );
        }}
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
        {merchant && !full && <ListState query={query} empty emptyText="تعذّر التحقق من التاجر" />}
        {full && !full.isActive && <p role="alert">حساب التاجر متوقف.</p>}
        {full?.isActive && !allowed && !stores.length && (
          <p role="alert">لا يوجد مكان استلام متاح لهذا التاجر في فرعك.</p>
        )}
        {field}
        <TextField label="ملاحظة للمندوب (اختياري)" name="note" error={errors.note} />
        <FormActions disabled={!ready} save={save} label="سجّل الطلب" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
