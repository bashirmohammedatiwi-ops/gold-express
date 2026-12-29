"use client";

import { GOVERNORATES, type RepeatedRow, repeatedList } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ListState, Panel } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import { Count, Pager, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { formatDate, formatNumber } from "@/lib/format";
import { repeatedReportQuery } from "@/lib/report-queries";

export default function RepeatedReportPage() {
  const { filters, set, period } = useReport("page");
  const query = useQuery({ ...repeatedReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const columns: ReportColumn<RepeatedRow>[] = [
    {
      label: "الزبون",
      cell: ({ recipientName, phone }) => (
        <>
          {recipientName ?? "بلا اسم"}
          <span className="block text-xs font-normal text-muted tabular-nums">
            <bdi dir="ltr">{phone}</bdi>
          </span>
        </>
      ),
    },
    {
      label: "المتجر",
      cell: ({ storeName, merchantName }) => (
        <>
          {storeName ?? merchantName}
          {storeName && <span className="block text-xs text-muted">{merchantName}</span>}
        </>
      ),
    },
    { label: "المحافظة", cell: ({ governorate }) => GOVERNORATES[governorate] },
    {
      label: "شحناته",
      cell: ({ number, count }) => (
        <Count value={count} href={listHref(repeatedList(filters, number))} />
      ),
    },
    { label: "لم تنته بعد", cell: ({ open }) => <Count value={open} /> },
    { label: "آخرها", cell: ({ lastAt }) => formatDate(lastAt) },
  ];
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="repeated"
      filters={filters}
      onChange={ask}
      headline={
        data && {
          value: formatNumber(data.rows),
          label: "من الزبائن لهم أكثر من شحنة من المتجر نفسه",
          figures: [{ label: "شحناتهم", value: formatNumber(data.shipments) }],
        }
      }
      countedBy={`كل شحنة تُعدّ بيوم إضافتها، ${period}. الملغاة لا تُعدّ.`}
    >
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable columns={columns} rows={data.items} keyOf={({ number }) => number} />
        )}
        {data && <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا زبون تكررت شحناته في هذه الأيام."
        />
      </Panel>
    </ReportPage>
  );
}
