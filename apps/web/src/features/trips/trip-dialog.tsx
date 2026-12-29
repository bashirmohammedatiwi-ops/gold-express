"use client";

import { can, nextArrival } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption, DestinationField } from "@/components/choices";
import {
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  Notice,
  SelectField,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";
import { branchRoutesQuery, courierRowsQuery } from "@/lib/work-queries";

/** رحلة جديدة من هذا الفرع. تُفتح ثم يبدأ التحميل فيها بالمسح */
export function TripDialog({
  paused = false,
  fromBranchId,
  toBranchId,
  onClose,
}: {
  paused?: boolean;
  fromBranchId: number;
  toBranchId?: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const me = useMe();
  const canRead =
    can(me, "branches.read") || can(me, "couriers.witness") || can(me, "couriers.supervise");
  const rows = useQuery({ ...courierRowsQuery(fromBranchId), enabled: canRead });
  const drivers = (canRead && rows.isSuccess ? rows.data : []).filter(
    ({ isActive, onLeave }) => isActive && !onLeave,
  );
  const [isRelay, setRelay] = useState(false);
  const [destination, setDestination] = useState(toBranchId);
  const route = useQuery({
    ...branchRoutesQuery({ fromBranchId, toBranchId: destination ?? 0 }),
    enabled: canRead && destination !== undefined,
  }).data?.items.find(({ isActive }) => isActive);
  // ما كتبه بيده يبقى ولو غيّر الوجهة، وما لم يكتبه يأتي من المسار
  const [chosen, setChosen] = useState<{ driverId?: string; expectedAt?: string }>({});
  const usual = drivers.find(({ courierId }) => courierId === route?.driverId)?.courierId;
  const driverId = chosen.driverId ?? usual ?? "";
  const expectedAt = chosen.expectedAt ?? (route ? nextArrival(route) : "");
  const save = useSave((body: object) => api<{ id: number }>("/trips", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  const blocked = paused || !drivers.some((d) => d.courierId === driverId);
  if (!canRead || !drivers.length)
    return (
      <Dialog title="رحلة جديدة" onClose={onClose}>
        {!canRead ? (
          <p>لا تملك صلاحية قراءة السائقين. اطلب من مشرف الفرع فتح الرحلة.</p>
        ) : (
          <ListState
            query={{ isPending: rows.isPending, error: rows.error, refetch: rows.refetch }}
            empty
            emptyText="لا يوجد سائق متاح في الفرع"
          />
        )}
      </Dialog>
    );
  return (
    <Dialog title="رحلة جديدة" onClose={onClose}>
      <form
        onSubmit={(event) => {
          const form = formObject(event);
          if (blocked || save.isPending) return;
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
        <DestinationField
          from={fromBranchId}
          defaultValue={toBranchId}
          onChange={setDestination}
          error={errors.toBranchId}
        />
        {route && route.carriedBy !== "courier" && (
          <Notice tone="neutral">
            تحملها {route.haulerName}. اختر من يسلّمها لها، والشحنات على ذمته حتى تصل.
          </Notice>
        )}
        <SelectField
          label={route && route.carriedBy !== "courier" ? "من يسلّمها" : "السائق"}
          name="driverId"
          value={driverId}
          onChange={(event) => setChosen({ ...chosen, driverId: event.target.value })}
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
          value={expectedAt}
          onChange={(event) => setChosen({ ...chosen, expectedAt: event.target.value })}
          required
          error={errors.expectedAt}
        />
        <TextField label="السيارة (اختياري)" name="vehicle" error={errors.vehicle} />
        <CheckLine checked={isRelay} onChange={setRelay}>
          تمر بهذا الفرع في طريقها إلى غيره، وتحمل شحناته أيضاً
        </CheckLine>
        {paused && (
          <Notice tone="warn">
            توقّف فتح الرحلة لحين التأكد من أعمال المخزن. راجع القائمة إذا تغيّرت الوجهة.
          </Notice>
        )}
        <FormActions
          disabled={blocked}
          save={save}
          label="افتحها وابدأ التحميل"
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}
