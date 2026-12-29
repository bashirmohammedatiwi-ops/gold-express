import { type MapReport, STAGE_LANES, type StageLane, WORK_STAGES } from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { Panel, PanelTitle, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { Count } from "./report-table";

type Station = MapReport["stages"][number];

/**
 * خط واحد من الخريطة: محطاته مراحل الشحنة بترتيبها، وطول العمود عدد ما فيها، والأحمر منه ما تأخر.
 * الخطان على مقياس واحد، فيُقارن أي عمود بأي عمود.
 */
export function StageLine({
  lane,
  stages,
  most,
  worst,
  listOf,
}: {
  lane: StageLane;
  stages: readonly Station[];
  /** أكبر عدد في الخريطة كلها */
  most: number;
  /** المرحلة التي فيها أكثر المتأخر */
  worst: Station | undefined;
  listOf: (wanted: { stage: Station["stage"]; isLate?: boolean; branchId?: number }) => string;
}) {
  return (
    <Panel>
      <PanelTitle>{STAGE_LANES[lane]}</PanelTitle>
      <ol className="px-5 pt-1 pb-5">
        {stages
          .filter(({ stage }) => WORK_STAGES[stage].lane === lane)
          .map((station) => {
            const { stage, count, late, worst: branch } = station;
            const { label, turn } = WORK_STAGES[stage];
            return (
              <li
                key={stage}
                className="group relative grid grid-cols-[auto_1fr_auto] gap-x-3 pb-5 last:pb-0"
              >
                <span
                  aria-hidden
                  className="absolute start-1.75 top-4 -bottom-1.5 w-0.5 bg-step-line group-last:hidden"
                />
                <span
                  aria-hidden
                  className={clsx(
                    "relative mt-1.5 size-4 rounded-full border-2",
                    count === 0 && "border-step-line bg-panel",
                    count > 0 &&
                      (station === worst ? "border-gold bg-gold" : "border-brand bg-brand"),
                  )}
                />
                <div className="min-w-0">
                  <p className={clsx("font-semibold", count === 0 && "text-muted")}>{label}</p>
                  {count > 0 && (
                    <>
                      <p className="text-xs text-muted">{turn}</p>
                      <span
                        aria-hidden
                        className="mt-2 flex h-2.5 min-w-1 gap-0.5 overflow-hidden rounded-sm transition-[width]"
                        style={{ width: `${(count / most) * 100}%` }}
                      >
                        {late > 0 && <span className="bg-bad" style={{ flexGrow: late }} />}
                        {count > late && (
                          <span className="bg-brand" style={{ flexGrow: count - late }} />
                        )}
                      </span>
                    </>
                  )}
                  {branch && (
                    <p className="mt-1.5 text-xs text-muted">
                      أكثر المتأخر في{" "}
                      <Link
                        href={listOf({ stage, isLate: true, branchId: branch.id })}
                        className={textLink}
                      >
                        {branch.name}: {formatNumber(branch.late)}
                      </Link>
                    </p>
                  )}
                </div>
                <p className="text-end">
                  <span className="block text-lg leading-tight">
                    <Count value={count} href={listOf({ stage })} />
                  </span>
                  {late > 0 && (
                    <Link
                      href={listOf({ stage, isLate: true })}
                      className="text-xs text-bad tabular-nums hover:underline"
                    >
                      {formatNumber(late)} متأخرة
                    </Link>
                  )}
                </p>
              </li>
            );
          })}
      </ol>
    </Panel>
  );
}
