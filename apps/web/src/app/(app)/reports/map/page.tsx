"use client";

import { LATE_HOURS, type MapReport, mapList, REPORTS, WORK_STAGES } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, PanelTitle, textLink } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import { Count, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { StageLine } from "@/features/reports/stage-line";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { formatNumber } from "@/lib/format";
import { mapReportQuery } from "@/lib/report-queries";

const BRANCHES: ReportColumn<MapReport["branches"][number]>[] = [
  {
    label: "الفرع",
    cell: ({ id, name }) => (
      <Link href={`/reports/map?branchId=${id}`} className={textLink}>
        {name}
      </Link>
    ),
  },
  {
    label: "الآن فيه",
    cell: ({ id, count }) => <Count value={count} href={listHref(mapList({ branchId: id }, {}))} />,
  },
  {
    label: "متأخرة",
    cell: ({ id, late }) => (
      <Count value={late} href={listHref(mapList({ branchId: id }, { isLate: true }))} isAlert />
    ),
  },
  {
    label: "أكثر ما يتأخر فيه",
    cell: ({ late, stage }) => (late > 0 && stage ? WORK_STAGES[stage].label : "-"),
  },
];

export default function MapReportPage() {
  const { filters, set, place } = useReport();
  const { regionId, branchId } = filters;
  const query = useQuery(mapReportQuery({ regionId, branchId }));
  const { data } = query;
  const total = data?.total;
  const stages = data?.stages ?? [];
  const [worst] = stages.filter(({ late }) => late > 0).toSorted((a, b) => b.late - a.late);
  const lines = {
    ...{ stages, worst, most: Math.max(1, ...stages.map(({ count }) => count)) },
    listOf: ({ branchId, ...wanted }: Parameters<Parameters<typeof StageLine>[0]["listOf"]>[0]) =>
      listHref(mapList(branchId ? { branchId } : place, wanted)),
  };
  return (
    <ReportPage
      name="map"
      filters={filters}
      onChange={set}
      hasPeriod={false}
      headline={
        total && {
          value: formatNumber(total.count),
          label: "شحنة لم تنته بعد",
          figures: [
            {
              label: "متأخرة",
              value: formatNumber(total.late),
              href: listHref(mapList(place, { isLate: true })),
              isAlert: total.late > 0,
            },
            ...(worst
              ? [
                  {
                    label: `أكثرها: ${WORK_STAGES[worst.stage].label}`,
                    value: formatNumber(worst.late),
                    href: lines.listOf({ stage: worst.stage, isLate: true }),
                  },
                ]
              : []),
          ],
        }
      }
      countedBy={`حال الشحنات الآن حيث هي، وتتحدث وحدها كل نصف دقيقة. المتأخرة ما لم تتحرك منذ أكثر من ${LATE_HOURS} ساعة.`}
    >
      {data && data.total.count > 0 && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <StageLine lane="forward" {...lines} />
          <div className="grid gap-5">
            <StageLine lane="return" {...lines} />
            {data.branches.length > 0 && (
              <Panel>
                <PanelTitle
                  aside={
                    <Link href="/reports/stages" className={textLink}>
                      {REPORTS.stages.label}
                    </Link>
                  }
                >
                  أين تتكدس
                </PanelTitle>
                <ReportTable columns={BRANCHES} rows={data.branches} keyOf={({ id }) => id} />
              </Panel>
            )}
          </div>
        </div>
      )}
      <ListState query={query} empty={total?.count === 0} emptyText="لا شحنة هنا لم تنته." />
    </ReportPage>
  );
}
