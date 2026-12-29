"use client";

import {
  CALLS_BY,
  type CallsBy,
  type CallsReport,
  type CallsRow,
  calledList,
  hourSaid,
  reachedShare,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ListState, Panel } from "@/components/ui";
import { DayColumns } from "@/features/reports/day-columns";
import { ByPicker } from "@/features/reports/report-filters";
import { ReportPage } from "@/features/reports/report-page";
import {
  Count,
  Pager,
  type ReportColumn,
  ReportTable,
  ShareBar,
} from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { formatNumber, formatShare, formatSpan, namedDay } from "@/lib/format";
import { callsReportQuery } from "@/lib/report-queries";

type Row = CallsReport["total"] & Partial<CallsRow>;

const nameOf = (by: CallsBy, name = ""): string => {
  if (by === "day") return namedDay(name);
  return by === "hour" ? hourSaid(Number(name)) : name;
};

export default function CallsReportPage() {
  const { filters, set, place, period } = useReport("by", "page");
  const by = (filters.by || "day") as CallsBy;
  const query = useQuery({ ...callsReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const total: Row | undefined = data?.total;
  const tickets = data?.tickets;
  /** لليوم وللموظف شرط في قائمة الشحنات. وغيرهما عدد بلا قائمة */
  const list = ({ key }: Row) => {
    const isListed = key === undefined || by === "day" || by === "who";
    const row = { day: by === "day" ? key : undefined, who: by === "who" ? key : undefined };
    return isListed ? listHref(calledList({ ...filters, ...place }, row)) : undefined;
  };
  const columns: ReportColumn<Row>[] = [
    { label: CALLS_BY[by], cell: ({ name }) => nameOf(by, name) },
    { label: "الاتصالات", cell: ({ calls }) => <Count value={calls} /> },
    { label: "رد منهم", cell: (row) => <ShareBar value={reachedShare(row)} /> },
    { label: "انتهت بموعد", cell: ({ dates }) => <Count value={dates} /> },
    { label: "انتهت براجع", cell: ({ returns }) => <Count value={returns} /> },
    {
      label: "الشحنات",
      cell: (row) => <Count value={row.shipments} href={list(row)} />,
    },
  ];
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="calls"
      filters={filters}
      onChange={ask}
      headline={
        total &&
        tickets && {
          value: formatNumber(total.calls),
          label: "اتصال متابعة",
          figures: [
            { label: "رد منهم", value: formatShare(reachedShare(total)) },
            { label: "تذاكر فُتحت", value: formatNumber(tickets.opened) },
            {
              label: "أول رد عليها بعد",
              value:
                tickets.firstAnswer.value === null ? "—" : formatSpan(tickets.firstAnswer.value),
              note: `من ${formatNumber(tickets.answered)} تذكرة`,
            },
          ],
        }
      }
      choices={<ByPicker value={by} labels={CALLS_BY} onChange={(chosen) => ask({ by: chosen })} />}
      countedBy={`كل اتصال يُعدّ بيومه، والتذكرة بيوم فتحها، ${period}. الشحنة التي اتصلنا بشأنها مرتين اتصالان وشحنة واحدة.`}
    >
      {data && by === "day" && data.items.length > 1 && (
        <DayColumns
          title="الاتصالات كل يوم"
          days={data.items.map((row) => ({
            ...{ day: row.name, value: row.calls },
            note: `رد منهم ${formatShare(reachedShare(row))}`,
          }))}
        />
      )}
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={columns}
            rows={by === "day" ? data.items.toReversed() : data.items}
            keyOf={({ key = "" }) => key}
            total={total}
          />
        )}
        {data && by !== "day" && (
          <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />
        )}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا اتصال في هذه الأيام."
        />
      </Panel>
    </ReportPage>
  );
}
