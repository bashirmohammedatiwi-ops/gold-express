"use client";

import { onTimeShare, type PickupsReport, type PickupsRow } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, textLink } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import {
  Count,
  Pager,
  type ReportColumn,
  ReportTable,
  ShareBar,
} from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { formatNumber } from "@/lib/format";
import { pickupsReportQuery } from "@/lib/report-queries";

type Row = PickupsReport["total"] & Partial<PickupsRow>;

const COLUMNS: ReportColumn<Row>[] = [
  {
    label: "المندوب",
    cell: ({ key, name, note }) => (
      <>
        {key ? (
          <Link href={`/couriers/${key}`} className={textLink}>
            {name}
          </Link>
        ) : (
          name
        )}
        {note && <span className="block text-xs font-normal text-muted">{note}</span>}
      </>
    ),
  },
  { label: "الطلبات", cell: ({ asked }) => <Count value={asked} /> },
  { label: "استُلمت", cell: ({ done }) => <Count value={done} /> },
  { label: "استُلمت في موعدها", cell: (row) => <ShareBar value={onTimeShare(row)} /> },
  { label: "عاد بلا استلام", cell: ({ missed }) => <Count value={missed} /> },
];

export default function PickupsReportPage() {
  const { filters, set, period } = useReport("page");
  const query = useQuery({ ...pickupsReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const total: Row | undefined = data?.total;
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="pickups"
      filters={filters}
      onChange={ask}
      headline={
        total && {
          value: formatNumber(total.done),
          label: "طلب استلام أُنجز",
          figures: [
            { label: "الطلبات", value: formatNumber(total.asked) },
            { label: "في موعدها", value: formatNumber(total.onTime) },
            { label: "عاد بلا استلام", value: formatNumber(total.missed) },
          ],
        }
      }
      countedBy={`كل طلب يُعدّ بيوم موعده، ${period}. و«عاد بلا استلام» بيوم الزيارة، ولو أُسند الطلب بعدها إلى غيره. الملغى لا يُعدّ.`}
    >
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={COLUMNS}
            rows={data.items}
            keyOf={({ key }) => key ?? "none"}
            total={total}
          />
        )}
        {data && <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا طلب استلام في هذه الأيام."
        />
      </Panel>
    </ReportPage>
  );
}
