import type { DispatchArea } from "@dahab/shared";
import { Button, Panel } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import type { DispatchPlace } from "./candidates";
import { UnplannedPart } from "./unplanned";

/** منطقة ومن يأخذها. الشريط حصة شحناتها من حمولة المندوب في يومه */
export function AreaCard({
  area,
  loads,
  place,
  onChange,
}: {
  area: DispatchArea;
  loads: Map<string, number>;
  place: DispatchPlace | undefined;
  onChange: () => void;
}) {
  const { areaName, count, unplanned, planned } = area;
  return (
    <Panel className="flex flex-col gap-3 p-5">
      <h2 className="flex items-baseline justify-between gap-3 text-lg">
        {areaName}
        <span className="figure">{formatNumber(count)}</span>
      </h2>
      {unplanned > 0 && <UnplannedPart area={area} place={place} />}
      {planned.length > 0 && (
        <ul className="grid gap-3">
          {planned.map(({ courierId, courierName, count: given, overCash }) => (
            <li key={courierId}>
              <p className="flex justify-between gap-3">
                <span>
                  {courierName}
                  {overCash && <b className="block text-xs text-bad">فوق حد نقده</b>}
                </span>
                <b className="tabular-nums">{formatNumber(given)}</b>
              </p>
              <span aria-hidden className="mt-1.5 block h-1.5 rounded-sm bg-brand-tint">
                <span
                  className="block h-full rounded-sm bg-brand"
                  style={{
                    width: `${Math.min(1, given / (loads.get(courierId) ?? given)) * 100}%`,
                  }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      {place && planned.length > 0 && (
        <Button
          variant="quiet"
          aria-label={`غيّر توزيع ${areaName}`}
          onClick={onChange}
          className="mt-auto self-end"
        >
          غيّر
        </Button>
      )}
    </Panel>
  );
}
