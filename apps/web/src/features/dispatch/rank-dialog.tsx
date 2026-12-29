"use client";

import type { AreaCouriers } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ArrowUp, X } from "lucide-react";
import { useState } from "react";
import { Button, Dialog, FormActions, SelectField } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { courierRowsQuery } from "@/lib/work-queries";
import { othersOf, rankedOf } from "./area-order";

/** الأول تُقترح عليه أولاً، وما لا يتسع له يذهب إلى من بعده */
export function RankDialog({
  area,
  branchId,
  onClose,
}: {
  area: AreaCouriers;
  branchId: number;
  onClose: () => void;
}) {
  const [ranked, setRanked] = useState(rankedOf(area).map(({ courierId }) => courierId));
  const [others, setOthers] = useState(othersOf(area).map(({ courierId }) => courierId));
  const rows = useQuery(courierRowsQuery(branchId)).data ?? [];
  const names = new Map([
    ...rows.map((row) => [row.courierId, row.courierName] as const),
    ...area.couriers.map((row) => [row.courierId, row.courierName] as const),
  ]);
  const free = rows.filter(
    ({ courierId, isActive }) =>
      isActive && !ranked.includes(courierId) && !others.includes(courierId),
  );
  const save = useSave(() =>
    api(`/dispatch/areas/${area.areaId}`, { method: "PUT", body: { ranked, others } }),
  );
  const without = (list: string[], id: string) => list.filter((one) => one !== id);
  const raise = (id: string, at: number) => setRanked(without(ranked, id).toSpliced(at - 1, 0, id));
  const nameOf = (id: string) => names.get(id) ?? "";
  return (
    <Dialog
      title={`من يأخذ ${area.areaName}؟`}
      description="الاقتراح يبدأ بالأول، وما لا يتسع له يذهب إلى من بعده"
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
      >
        {ranked.length > 0 && (
          <ol className="divide-y divide-line">
            {ranked.map((id, i) => (
              <li key={id} className="flex min-h-13 items-center gap-2">
                <b className="w-7 text-lg text-link tabular-nums">{formatNumber(i + 1)}</b>
                <span className="min-w-0 flex-1 font-semibold">{nameOf(id)}</span>
                {i > 0 && (
                  <Button
                    type="button"
                    variant="quiet"
                    aria-label={`قدّم ${nameOf(id)}`}
                    onClick={() => raise(id, i)}
                  >
                    <ArrowUp aria-hidden className="size-4.5" />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="quiet"
                  aria-label={`أخرج ${nameOf(id)} من المنطقة`}
                  onClick={() => setRanked(without(ranked, id))}
                >
                  <X aria-hidden className="size-4.5" />
                </Button>
              </li>
            ))}
          </ol>
        )}
        {others.length > 0 && (
          <div>
            <p className="font-semibold">يعرفونها بلا أولوية</p>
            <ul className="divide-y divide-line">
              {others.map((id) => (
                <li key={id} className="flex min-h-13 items-center gap-2">
                  <span className="min-w-0 flex-1">{nameOf(id)}</span>
                  <Button
                    type="button"
                    variant="quiet"
                    aria-label={`رتّب ${nameOf(id)}`}
                    onClick={() => {
                      setOthers(without(others, id));
                      setRanked([...ranked, id]);
                    }}
                  >
                    رتّبه
                  </Button>
                  <Button
                    type="button"
                    variant="quiet"
                    aria-label={`أخرج ${nameOf(id)} من المنطقة`}
                    onClick={() => setOthers(without(others, id))}
                  >
                    <X aria-hidden className="size-4.5" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {free.length > 0 && (
          <SelectField
            label="أضف مندوباً"
            value=""
            onChange={(event) => setRanked([...ranked, event.target.value])}
          >
            <option value="">اختر</option>
            {free.map(({ courierId, courierName }) => (
              <option key={courierId} value={courierId}>
                {courierName}
              </option>
            ))}
          </SelectField>
        )}
        <FormActions save={save} label="حفظ" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
