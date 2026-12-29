"use client";

import {
  beforeSilenceList,
  type MerchantsRow,
  SILENCES,
  SILENT_DAYS,
  type Silence,
  USUAL_ORDERS,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { LabelOptions } from "@/components/choices";
import { FilterSelect, ListState, Panel, PanelTitle, textLink } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import { Count, Pager, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { queryString } from "@/lib/api";
import { formatDate, formatNumber } from "@/lib/format";
import { merchantsReportQuery } from "@/lib/report-queries";

const COLUMNS: ReportColumn<MerchantsRow>[] = [
  {
    label: "التاجر",
    cell: ({ id, name, branchName }) => (
      <>
        <Link href={`/merchants/${id}`} className={textLink}>
          {name}
        </Link>
        <span className="block text-xs font-normal text-muted">{branchName}</span>
      </>
    ),
  },
  { label: "آخر شحنة", cell: ({ lastDay }) => (lastDay ? formatDate(lastDay) : "لا شحنة له") },
  { label: "منذ كم يوم", cell: ({ days }) => formatNumber(days) },
  {
    label: "كان يرسل في الشهر",
    cell: (row) => <Count value={row.before} href={listHref(beforeSilenceList(row))} />,
  },
];

export default function MerchantsReportPage() {
  const { filters, set } = useReport("silence", "page");
  const silence = (filters.silence || "soon") as Silence;
  const query = useQuery({ ...merchantsReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="merchants"
      filters={filters}
      onChange={ask}
      hasPeriod={false}
      headline={
        data && {
          value: formatNumber(data.counts.soon),
          label: "من التجار على وشك التوقف",
          figures: (["month", "quarter", "never"] as const).map((code) => ({
            label: SILENCES[code],
            value: formatNumber(data.counts[code]),
            href: `/reports/merchants${queryString({ ...filters, page: "", silence: code })}`,
          })),
        }
      }
      choices={
        <FilterSelect
          label="الحال"
          className="sm:w-60"
          value={silence}
          onChange={({ target }) => ask({ silence: target.value })}
        >
          <LabelOptions labels={SILENCES} />
        </FilterSelect>
      }
      countedBy={`الأيام من يوم إضافة آخر شحنة له إلى اليوم. «على وشك التوقف» من كان يرسل ${USUAL_ORDERS} شحنات أو أكثر في الشهر ولم يرسل منذ ${SILENT_DAYS.soon} أيام.`}
    >
      <Panel>
        <PanelTitle
          aside={
            <Link href="/reports/entered?by=merchant&from=today-29&to=today" className={textLink}>
              طلبات كل تاجر يوماً بيوم
            </Link>
          }
        >
          {SILENCES[silence]}
        </PanelTitle>
        {data && data.items.length > 0 && (
          <ReportTable columns={COLUMNS} rows={data.items} keyOf={({ id }) => id} />
        )}
        {data && <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />}
        <ListState query={query} empty={data?.items.length === 0} emptyText="لا أحد هنا الآن." />
      </Panel>
    </ReportPage>
  );
}
