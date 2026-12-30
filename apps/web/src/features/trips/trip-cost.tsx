"use client";

import { can, counted, type Trip, type TripDetail } from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import {
  AmountField,
  Button,
  Dialog,
  FormActions,
  fieldErrors,
  Panel,
  TextArea,
  textLink,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { useTripLock } from "./trip-scope";

type Cost = NonNullable<Trip["cost"]>;

/** ما كلّفته الرحلة على الشركة، ومن أين جاء الرقم، ومن غيّره ولماذا */
export function TripCostPanel({ trip, cost }: { trip: TripDetail; cost: Cost }) {
  const me = useMe();
  const [changing, setChanging] = useState(false);
  // يتحقق الخادم من نطاق فرع الانطلاق، فقد تكون الرحلة واردة من إقليم آخر.
  const canChange =
    trip.canChangeCost &&
    can(me, "cash.approve") &&
    (me.scope !== "branch" || me.branchId === trip.fromBranchId);
  const load = [
    cost.center > 0 && `${counted(cost.center, "shipment")} للمركز`,
    cost.outskirts > 0 && `${counted(cost.outskirts, "shipment")} للأطراف`,
  ]
    .filter(Boolean)
    .join("، و");
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 p-5">
        <div className="min-w-0 grow">
          <p className="font-semibold">
            {cost.amount === null
              ? "بلا كلفة: لا مسار بين الفرعين"
              : `كلّفت الشركة ${formatNumber(cost.amount)} د.ع`}
          </p>
          <p className="text-muted">
            {cost.note
              ? `غيّرها ${cost.byName}: ${cost.note}${
                  cost.byRoute === null ? "" : `. حسبها المسار ${formatNumber(cost.byRoute)}`
                }`
              : cost.amount === null
                ? "لا تدخل كلفتها في التقارير حتى تُكتب."
                : `حُسبت عند الانطلاق من مسارها: ${load}`}
          </p>
          {cost.amount === null && can(me, "branches.write") && (
            <Link href="/branches/routes" className={textLink}>
              أضف المسار للرحلات القادمة
            </Link>
          )}
        </div>
        {canChange && (
          <Button variant="secondary" onClick={() => setChanging(true)}>
            {cost.amount === null ? "اكتب كلفتها" : "غيّر الكلفة"}
          </Button>
        )}
      </div>
      {changing && canChange && (
        <CostDialog trip={trip} cost={cost} onClose={() => setChanging(false)} />
      )}
    </Panel>
  );
}

function CostDialog({ trip, cost, onClose }: { trip: Trip; cost: Cost; onClose: () => void }) {
  const save = useSave((body: object) => api(`/trips/${trip.id}/cost`, { method: "PUT", body }));
  const lock = useTripLock();
  const errors = fieldErrors(save.error);
  return (
    <Dialog
      title={`كلفة الرحلة ${trip.id}`}
      description="رقم للتقارير وحدها، ولا يُخرج نقداً من الصندوق. ما دُفع يُكتب في المصروفات."
      onClose={onClose}
      dismissable={!save.isPending}
    >
      <form
        onSubmit={(event) => {
          const form = formObject(event);
          if (save.isPending || !lock.begin()) return;
          save.mutate(
            { cost: Number(form.cost), note: form.note },
            { onSuccess: onClose, onError: lock.release },
          );
        }}
        className="grid gap-4"
      >
        <AmountField
          label="الكلفة (د.ع)"
          name="cost"
          min={0}
          defaultValue={cost.amount ?? ""}
          error={errors.cost}
        />
        <TextArea label="السبب" name="note" required error={errors.note} />
        <FormActions
          save={save}
          label="احفظ الكلفة"
          {...(!save.isPending && { onCancel: onClose })}
        />
      </form>
    </Dialog>
  );
}
