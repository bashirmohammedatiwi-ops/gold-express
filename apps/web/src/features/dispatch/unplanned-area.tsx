"use client";

import type { DispatchArea } from "@dahab/shared";
import { counted } from "@dahab/shared";
import { useState } from "react";
import { Button, FormError, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { hasRoom, roomText } from "./room-text";

/** الأنسب يكفي غالباً، والبقية عند الطلب */
const SHOWN = 3;

/** منطقة بلا مندوب، ومن يستطيع أخذها. المندوب الممتلئ يُعطى إذا قرر المشرف */
export function UnplannedArea({
  area: { areaId, areaName, unplanned, candidates },
  branchId,
  day,
  mayPlan,
}: {
  area: DispatchArea;
  branchId: number;
  day: string;
  mayPlan: boolean;
}) {
  const [all, setAll] = useState(false);
  const assign = useSave((body: { courierId: string; count: number }) =>
    api("/dispatch/assign", {
      method: "POST",
      body: { branchId, day, areaId, fromCourierId: null, ...body },
    }),
  );
  return (
    <Panel waiting>
      <PanelTitle>
        {areaName}: {counted(unplanned, "shipment")} بلا مندوب
      </PanelTitle>
      <Rows>
        {candidates.slice(0, all ? undefined : SHOWN).map((candidate, index) => {
          const { courierId, courierName, room, knowsArea } = candidate;
          // من له مكان يأخذ ما يتسع له، والممتلئ يأخذها كلها بقرار المشرف
          const count = hasRoom(candidate) ? Math.min(room, unplanned) : unplanned;
          return (
            <Row
              key={courierId}
              title={courierName}
              detail={[roomText(candidate), knowsArea && `يعرف ${areaName}`]
                .filter(Boolean)
                .join("، ")}
              aside={
                mayPlan && (
                  <Button
                    variant={index === 0 ? "primary" : "secondary"}
                    disabled={assign.isPending}
                    onClick={() => assign.mutate({ courierId, count })}
                  >
                    أعطه {formatNumber(count)}
                  </Button>
                )
              }
            />
          );
        })}
      </Rows>
      {candidates.length === 0 && (
        <p className="px-5 pb-5 text-muted">لا يوجد مندوب يعمل في هذا اليوم.</p>
      )}
      <FormError error={assign.error} />
      {!all && candidates.length > SHOWN && (
        <div className="px-3 pb-3">
          <Button variant="quiet" onClick={() => setAll(true)}>
            مندوب آخر من {formatNumber(candidates.length - SHOWN)}
          </Button>
        </div>
      )}
    </Panel>
  );
}
