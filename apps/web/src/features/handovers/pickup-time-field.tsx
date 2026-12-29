"use client";
import { can, type PickupTimeBody, pickupTimeText } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ChooseOption } from "@/components/choices";
import { ListState, SelectField } from "@/components/ui";
import { api, queryString } from "@/lib/api";
import { isoDate } from "@/lib/format";
import { meQuery } from "@/lib/queries";

interface Options {
  times: PickupTimeBody[];
  couriers: { courierId: string; courierName: string; onLeave: boolean }[];
}

function useOptions(branchId: number | undefined, requested?: string) {
  const { data: account } = useQuery(meQuery);
  const me = account?.user;
  const allowed =
    !!me &&
    !!branchId &&
    me.scope === "branch" &&
    branchId === me.branchId &&
    (can(me, "shipments.store") || can(me, "couriers.supervise"));
  const today = isoDate();
  const day = requested && requested > today ? requested : today;
  const query = useQuery({
    queryKey: ["pickup-options", branchId, me?.id, account?.cover?.id, me?.role, today, day],
    queryFn: ({ signal }) =>
      api<Options>(`/pickups/options${queryString({ branchId, day })}`, { signal }),
    enabled: allowed,
    staleTime: 15000,
    refetchInterval: 30000,
    retry: false,
  });
  const data = allowed && query.isSuccess && !query.isPlaceholderData ? query.data : undefined;
  return {
    data,
    ready: !!data && !query.isFetching,
    status: (message: string) =>
      !allowed ? (
        <p role="alert">اختر مكاناً في فرعك.</p>
      ) : (
        <ListState
          query={{ error: query.error, refetch: query.refetch, isPending: query.isPending }}
          empty
          emptyText={message}
        />
      ),
  };
}

export function usePickupCourier(
  branchId: number,
  current: string | null,
  error: string | undefined,
  day?: string,
) {
  const { data, ready, status } = useOptions(branchId, day);
  const [selected, setSelected] = useState("");
  const workers = data?.couriers.filter((c) => !c.onLeave && c.courierId !== current) ?? [];
  const value = workers.some((c) => c.courierId === selected) ? selected : "";
  const field = workers.length ? (
    <SelectField
      label="المندوب"
      name="courierId"
      required
      error={error}
      value={value}
      onChange={(event) => setSelected(event.target.value)}
    >
      <ChooseOption />
      {workers.map((c) => (
        <option key={c.courierId} value={c.courierId}>
          {c.courierName}
        </option>
      ))}
    </SelectField>
  ) : (
    status(
      current ? "لا يوجد مندوب آخر متاح لموعد الاستلام." : "لا يوجد مندوب متاح لموعد الاستلام.",
    )
  );
  return { field, courierId: ready ? value : "" };
}

export function usePickupTime(
  branchId: number | undefined,
  place: string,
  error: string | undefined,
) {
  const { data, ready, status } = useOptions(branchId);
  const [chosen, setChosen] = useState({ place: "", value: "" });
  const times = data?.times ?? [];
  const keyOf = (time: PickupTimeBody) => `${time.day} ${time.part}`;
  const time = times.find((t) => chosen.place === place && keyOf(t) === chosen.value);
  const field = !branchId ? null : times.length ? (
    <SelectField
      label="متى نستلمها؟"
      name="time"
      value={time ? keyOf(time) : ""}
      onChange={(event) => setChosen({ place, value: event.target.value })}
      required
      error={error}
    >
      <ChooseOption />
      {times.map((t) => (
        <option key={keyOf(t)} value={keyOf(t)}>
          {pickupTimeText(t, isoDate())}
        </option>
      ))}
    </SelectField>
  ) : (
    status("لا موعد متاحاً الآن.")
  );
  return { field, time: ready ? time : undefined };
}
