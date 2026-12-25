import { ATTEMPT_SUCCESS_LABEL, type Overview } from "@dahab/shared";
import Link from "next/link";
import { Panel, PanelTitle, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { AttemptSuccess } from "./delivery-figures";

export function RegionFigures({ regions }: { regions: Overview["regions"] }) {
  return (
    <Panel>
      <PanelTitle>{ATTEMPT_SUCCESS_LABEL} حسب الإقليم</PanelTitle>
      <ul className="divide-y divide-line">
        {regions.map((region) => (
          <li key={region.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
            <span>
              <Link href={`/?regionId=${region.id}`} className={textLink}>
                {region.name}
              </Link>
              <span className="block text-xs text-muted">
                الفروع: {formatNumber(region.branchCount)}
              </span>
            </span>
            <AttemptSuccess period={region} />
          </li>
        ))}
      </ul>
    </Panel>
  );
}
