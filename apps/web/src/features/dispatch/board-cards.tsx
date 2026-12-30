import type { DispatchArea } from "@dahab/shared";
import { useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { AreaCard } from "./area-card";
import type { DispatchPlace } from "./candidates";
import { MoveDialog } from "./move-dialog";

const PAGE = 12;
export function BoardCards({
  revision,
  cards,
  loads,
  place,
}: {
  revision: number;
  cards: DispatchArea[];
  loads: Map<string, number>;
  place: DispatchPlace | undefined;
}) {
  const [limit, setLimit] = useState(PAGE);
  const [moving, setMoving] = useState<{ areaId: number; revision: number }>();
  const shown = cards.slice(0, limit);
  const current =
    moving?.revision === revision ? shown.find((area) => area.areaId === moving.areaId) : undefined;
  const grid = useRef<HTMLDivElement>(null);
  const focus = useRef(false);
  useLayoutEffect(() => {
    if (!focus.current) return;
    focus.current = false;
    const card = grid.current?.children.item(limit - PAGE);
    if (card instanceof HTMLElement) card.focus();
  }, [limit]);
  return (
    <>
      <div ref={grid} className="grid gap-4.5 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((area) => (
          <div
            key={area.areaId}
            tabIndex={-1}
            className="grid min-w-0 rounded-control wrap-anywhere"
          >
            <AreaCard
              key={revision}
              area={area}
              loads={loads}
              place={place}
              onChange={() => setMoving({ areaId: area.areaId, revision })}
            />
          </div>
        ))}
      </div>
      {cards.length > PAGE && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          <span className="text-sm text-muted">
            {formatNumber(shown.length)} من {formatNumber(cards.length)} بطاقة
          </span>
          {cards.length > limit && (
            <Button
              variant="secondary"
              onClick={() => {
                focus.current = true;
                setLimit(limit + PAGE);
              }}
            >
              عرض المزيد من المناطق
            </Button>
          )}
          {limit > PAGE && (
            <Button
              variant="quiet"
              onClick={() => {
                focus.current = true;
                setLimit(PAGE);
              }}
            >
              طيّ المناطق
            </Button>
          )}
        </div>
      )}
      {current && place && (
        <MoveDialog
          area={current}
          branchId={place.branchId}
          day={place.day}
          onClose={() => setMoving(undefined)}
        />
      )}
    </>
  );
}
