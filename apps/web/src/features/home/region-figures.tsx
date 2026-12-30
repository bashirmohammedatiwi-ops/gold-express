import { ATTEMPT_SUCCESS_LABEL, type Overview } from "@dahab/shared";
import Link from "next/link";
import { Panel, PanelTitle } from "@/components/ui";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { AttemptSuccess } from "./delivery-figures";

export function RegionFigures({ regions, day }: { regions: Overview["regions"]; day: string }) {
  return (
    <Panel>
      <PanelTitle>{ATTEMPT_SUCCESS_LABEL} حسب الإقليم</PanelTitle>
      <ul className="divide-y divide-line">
        {regions.map((region) => (
          <li key={region.id}>
            <Link
              prefetch={false}
              href={`/${queryString({ regionId: region.id, day })}`}
              className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-sand"
            >
              <span>
                <span className="font-semibold text-link">{region.name}</span>
                <span className="block text-xs text-muted">
                  الفروع: {formatNumber(region.branchCount)}
                </span>
              </span>
              <AttemptSuccess period={region} />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
