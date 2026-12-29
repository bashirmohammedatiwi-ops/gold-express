"use client";

import type { OwnPickup, OwnPickupPlace, OwnPickupTime } from "@dahab/shared";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import { Button, Dialog, FormError, fieldErrors, Notice, TextField } from "@/components/ui";
import { formObject } from "@/lib/form";
import { useSave } from "@/lib/queries";
import { send } from "../api";

const keyOf = ({ day, part }: OwnPickupTime): string => `${day} ${part}`;

function useTime(times: readonly OwnPickupTime[]) {
  const [chosen, setChosen] = useState(times[0] && keyOf(times[0]));
  return {
    time: times.find((time) => keyOf(time) === chosen),
    field: {
      title: "متى يأتيك؟",
      name: "time",
      options: times.map((time) => ({ value: keyOf(time), label: time.label })),
      chosen,
      onChoose: setChosen,
    },
  };
}

/** يطلب المندوب إلى مكان واحد. الموعد الأقرب محدد، فيكفيه أن يضغط */
export function AskCourier({ place, isFirst }: { place: OwnPickupPlace; isFirst: boolean }) {
  const { time, field } = useTime(place.times);
  const [requestId] = useState(() => crypto.randomUUID());
  const save = useSave((note: string | undefined) =>
    send("/pickups", {
      ...{ requestId, storeId: place.storeId, day: time?.day, part: time?.part },
      note: note?.trim() || null,
    }),
  );
  const errors = fieldErrors(save.error);
  return (
    <form className="grid gap-4" onSubmit={(event) => save.mutate(formObject(event).note)}>
      <RadioCards {...field} error={errors.day ?? errors.part} />
      <TextField
        label="شيء يعرفه المندوب قبل أن يأتي؟ (اختياري)"
        name="note"
        placeholder="مثل: الباب الخلفي"
        error={errors.note}
      />
      <FormError error={save.error} />
      <Button
        type="submit"
        variant={isFirst ? "gold" : "primary"}
        size="main"
        busy={save.isPending}
      >
        اطلب المندوب
      </Button>
    </form>
  );
}

/** «غداً صباحاً، مع علي» */
export const comingText = ({ isOnWay, isLate, when, courierName }: OwnPickup): string => {
  if (isOnWay && courierName) return `${courierName} في الطريق إليك`;
  if (isLate) return `تأخر المندوب عن موعده: ${when}`;
  return `المندوب يأتيك ${when}${courierName ? `، ${courierName}` : ""}`;
};

/** طُلب، ولا شيء عليه حتى يصل. ويغيّر موعده حتى يخرج إليه */
export function AskedPickup({
  pickup,
  times,
}: {
  pickup: OwnPickup;
  times: readonly OwnPickupTime[];
}) {
  const [isMoving, setMoving] = useState(false);
  const cancel = useSave(() => send(`/pickups/${pickup.id}/cancel`));
  const needsCare = pickup.isLate || pickup.missed !== null;
  return (
    <div className="grid gap-3">
      <Notice tone={needsCare ? "warn" : "good"}>
        <p className="text-lg font-bold">{comingText(pickup)}</p>
        <p className="text-ink">
          {pickup.missed
            ? `زارك مندوب ولم يستلم: ${pickup.missed}. نرسله من جديد.`
            : pickup.isLate
              ? "الفرع يتابعه. وتستطيع أن تختار موعداً آخر."
              : "يعدّها معك، ثم تؤكد العدد من هنا."}
        </p>
      </Notice>
      <FormError error={cancel.error} />
      {pickup.mayChange && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setMoving(true)}>
            غيّر الموعد
          </Button>
          <Button variant="quiet" busy={cancel.isPending} onClick={() => cancel.mutate(undefined)}>
            لا أريد المندوب الآن
          </Button>
        </div>
      )}
      {isMoving && <MoveDialog id={pickup.id} times={times} onClose={() => setMoving(false)} />}
    </div>
  );
}

function MoveDialog({
  id,
  times,
  onClose,
}: {
  id: number;
  times: readonly OwnPickupTime[];
  onClose: () => void;
}) {
  const { time, field } = useTime(times);
  const save = useSave(() => send(`/pickups/${id}`, { day: time?.day, part: time?.part }, "PUT"));
  return (
    <Dialog title="موعد آخر" onClose={onClose}>
      <div className="grid gap-4">
        <RadioCards {...field} error={undefined} />
        <FormError error={save.error} />
        <Button
          size="main"
          busy={save.isPending}
          onClick={() => save.mutate(undefined, { onSuccess: onClose })}
        >
          غيّر الموعد
        </Button>
      </div>
    </Dialog>
  );
}
