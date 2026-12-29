"use client";

import {
  LATE_HOURS,
  STUCK_BY,
  STUCK_LABELS,
  type StuckBy,
  type StuckCounts,
  type StuckRow,
  stuckList,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ListState, Panel } from "@/components/ui";
import { ByPicker } from "@/features/reports/report-filters";
import { ReportPage } from "@/features/reports/report-page";
import { Count, Pager, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { formatNumber } from "@/lib/format";
import { stuckReportQuery } from "@/lib/report-queries";

type Row = StuckCounts & Partial<Pick<StuckRow, "key" | "name">>;
const COUNTS = Object.keys(STUCK_LABELS) as (keyof StuckCounts)[];

export default function StuckReportPage() {
  const { filters, set, place } = useReport("by", "page");
  const by = (filters.by || "branch") as StuckBy;
  const query = useQuery({ ...stuckReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const total: Row | undefined = data?.total;

  const list = (row: Row, count: keyof StuckCounts) =>
    listHref(
      stuckList({ ...place, by }, { ...(row.key !== undefined && { key: row.key }), count }),
    );
  const columns: ReportColumn<Row>[] = [
    { label: STUCK_BY[by], cell: ({ name }) => name },
    ...COUNTS.map((count) => ({
      label: STUCK_LABELS[count],
      cell: (row: Row) => (
        <Count value={row[count]} href={list(row, count)} isAlert={count === "days14"} />
      ),
    })),
  ];
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="stuck"
      filters={filters}
      onChange={ask}
      hasPeriod={false}
      headline={
        total && {
          value: formatNumber(total.late),
          label: `شحنة بلا حركة منذ أكثر من ${LATE_HOURS} ساعة`,
          figures: (["days7", "days14", "postponed"] as const).map((count) => ({
            label: STUCK_LABELS[count],
            value: formatNumber(total[count]),
            href: list(total, count),
            isAlert: count === "days14" && total[count] > 0,
          })),
        }
      }
      choices={<ByPicker value={by} labels={STUCK_BY} onChange={(chosen) => ask({ by: chosen })} />}
      countedBy="الأرقام حال الشحنات الآن حيث هي، منذ آخر حركة لها. ما وقف منذ أسبوعين معدود أيضاً في «منذ أسبوع»."
    >
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={columns}
            rows={data.items}
            keyOf={({ key }) => key ?? "none"}
            total={total}
          />
        )}
        {data && <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا شحنة متأخرة هنا الآن."
        />
      </Panel>
    </ReportPage>
  );
}
