"use client";

import { can, nextArrival } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChooseOption, DestinationField } from "@/components/choices";
import {
  Button,
  CheckLine,
  Dialog,
  FormActions,
  fieldErrors,
  ListState,
  Notice,
  SelectField,
  TextField,
} from "@/components/ui";
import type { StartScan } from "@/features/scan/use-start-scan";
import { api, queryString } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe, useSave } from "@/lib/queries";
import { branchRoutesQuery, courierRowsQuery } from "@/lib/work-queries";
import { useTripLock } from "./trip-scope";

/** رحلة جديدة من هذا الفرع. تُفتح ويبدأ تحميلها بالمسح فوراً */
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
    me.scope === "branch" &&
    me.branchId === fromBranchId &&
    can(me, "shipments.store") &&
    (can(me, "branches.read") || can(me, "couriers.witness") || can(me, "couriers.supervise"));
  const rows = useQuery({ ...courierRowsQuery(fromBranchId), enabled: canRead });
  const drivers = (canRead && rows.isSuccess ? rows.data : []).filter(
    ({ isActive, onLeave }) => isActive && !onLeave,
  );
  const [isRelay, setRelay] = useState(false);
  const [destination, setDestination] = useState(toBranchId);
  const routes = useQuery({
    ...branchRoutesQuery({ fromBranchId, toBranchId: destination ?? 0 }),
    enabled: canRead && destination !== undefined,
    retry: false,
  });
  const route =
    destination && routes.isSuccess && !routes.isPlaceholderData
      ? routes.data.items.find(({ isActive }) => isActive)
      : undefined;
  const lock = useTripLock();
  // ما كتبه بيده يبقى ولو غيّر الوجهة، وما لم يكتبه يأتي من المسار
  const [chosen, setChosen] = useState<{ driverId?: string; expectedAt?: string }>({});
  const usual = drivers.find(({ courierId }) => courierId === route?.driverId)?.courierId;
  const driverId = chosen.driverId ?? usual ?? "";
  const expectedAt = chosen.expectedAt ?? (route ? nextArrival(route) : "");
  const save = useSave((body: object) => api<{ id: number }>("/trips", { method: "POST", body }));
  const errors = fieldErrors(save.error);
  const scan = useSave((body: StartScan) =>
    api<{ id: number }>("/scan-sessions", { method: "POST", body }),
  );
  // فُتحت الرحلة، فإذا لم يُفتح المسح نفتح صفحتها وفيها «ابدأ التحميل»، ولا نفتح رحلة ثانية
  const load = (tripId: number) => {
    const trip = `/trips/${tripId}`;
    scan.mutate(
      { kind: "load", branchId: fromBranchId, tripId },
      {
        onSuccess: ({ id }) => router.push(`/scan/${id}${queryString({ back: trip })}`),
        onError: () => router.push(trip),
      },
    );
  };
  const busy = save.isPending || scan.isPending;
  const blocked =
    paused ||
    rows.isPaused ||
    rows.isFetching ||
    rows.isPlaceholderData ||
    !destination ||
    !routes.isSuccess ||
    routes.isPlaceholderData ||
    routes.isFetching ||
    routes.isPaused ||
    save.isSuccess ||
    !drivers.some((d) => d.courierId === driverId);
  if (!canRead || !drivers.length)
    return (
      <Dialog title="رحلة جديدة" onClose={onClose} dismissable={!busy}>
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
    <Dialog title="رحلة جديدة" onClose={onClose} dismissable={!busy}>
      <form
        onSubmit={(event) => {
          const form = formObject(event);
          if (
            blocked ||
            save.isPending ||
            Number(form.toBranchId) !== destination ||
            form.driverId !== driverId ||
            !lock.begin()
          )
            return;
          save.mutate(
            {
              fromBranchId,
              toBranchId: Number(form.toBranchId),
              driverId: form.driverId,
              vehicle: form.vehicle,
              expectedAt: `${form.expectedAt}:00+03:00`,
              isRelay,
            },
            { onError: lock.release, onSuccess: ({ id }) => load(id) },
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
        {destination && routes.isError && (
          <Notice tone="warn">
            تعذّر التحقق من مسار الرحلة.{" "}
            <Button variant="secondary" onClick={() => void routes.refetch()}>
              إعادة المحاولة
            </Button>
          </Notice>
        )}
        {destination && routes.isPaused && <p role="status">بانتظار الاتصال للتحقق من المسار.</p>}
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
        {paused && !busy && !save.isSuccess && (
          <Notice tone="warn">
            توقّف فتح الرحلة لحين التأكد من أعمال المخزن. راجع القائمة إذا تغيّرت الوجهة.
          </Notice>
        )}
        <FormActions
          disabled={blocked}
          save={{ error: save.error, isPending: busy }}
          label="افتحها وابدأ التحميل"
          {...(!busy && { onCancel: onClose })}
        />
      </form>
    </Dialog>
  );
}
