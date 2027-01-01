import type { DispatchArea } from "@dahab/shared";
import { Button, Panel } from "@/components/ui";
import { underText } from "@/features/couriers/main-courier";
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
  const { areaName, isCenter, count, unplanned, planned } = area;
  return (
    <Panel className="flex flex-col gap-3 p-5">
      <h2 className="flex items-baseline justify-between gap-3 text-lg">
        <span>
          {areaName}{" "}
          {!isCenter && <span className="ms-1 text-xs font-normal text-muted">الأطراف</span>}
        </span>
        <span className="figure whitespace-nowrap">{formatNumber(count)}</span>
      </h2>
      {unplanned > 0 && <UnplannedPart area={area} place={place} />}
      {planned.length > 0 && (
        <div className="flex items-start gap-3">
          <ul className="grid min-w-0 flex-1 gap-3">
            {planned.map((given) => (
              <Share key={given.courierId} given={given} load={loads.get(given.courierId)} />
            ))}
          </ul>
          {place && (
            <Button variant="quiet" aria-label={`غيّر توزيع ${areaName}`} onClick={onChange}>
              غيّر
            </Button>
          )}
        </div>
      )}
    </Panel>
  );
}

function Share({
  given: { courierName, mainName, count, overCash },
  load = count,
}: {
  given: DispatchArea["planned"][number];
  load: number | undefined;
}) {
  return (
    <li>
      <p className="font-semibold">{courierName}</p>
      {mainName && <p className="text-xs text-muted">{underText(mainName)}</p>}
      {overCash && <b className="block text-xs text-bad">فوق حد نقده</b>}
      <p className="text-xs text-muted tabular-nums">
        {formatNumber(count)} هنا من {formatNumber(load)} في يومه
      </p>
      <span aria-hidden className="mt-1.5 block h-1.5 rounded-sm bg-brand-tint">
        <span
          className="block h-full rounded-sm bg-brand"
          style={{ width: `${Math.min(1, count / load) * 100}%` }}
        />
      </span>
    </li>
  );
}
