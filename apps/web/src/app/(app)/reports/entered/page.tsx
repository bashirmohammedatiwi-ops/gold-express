"use client";

import {
  dayOfText,
  ENTERED_BY,
  ENTRY_SOURCE_LABELS,
  ENTRY_SOURCES,
  type EnteredBy,
  type EnteredCounts,
  type EnteredRow,
  type EntrySource,
  enteredList,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, textLink } from "@/components/ui";
import { DayBars, DayColumns } from "@/features/reports/day-columns";
import { ByPicker, OnlyMerchant, OnlyPerson } from "@/features/reports/report-filters";
import { ReportPage } from "@/features/reports/report-page";
import { Count, Pager, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { queryString } from "@/lib/api";
import { formatNumber, namedDay } from "@/lib/format";
import { enteredReportQuery } from "@/lib/report-queries";

type Row = EnteredCounts & Partial<Pick<EnteredRow, "key" | "name" | "days">>;

/** اسم التاجر أو الموظف أو الفرع يفتح أيامه وحده */
function Name({
  row: { key, name = "" },
  by,
  filters,
}: {
  row: Row;
  by: EnteredBy;
  filters: Record<string, string>;
}) {
  if (by === "day") return namedDay(name);
  if (!key) return name;
  const chosen = { who: "enteredBy", merchant: "merchantId", branch: "branchId" }[by];
  const alone = queryString({ ...filters, page: "", by: "", regionId: "", [chosen]: key });
  return (
    <Link href={`/reports/entered${alone}`} className={textLink}>
      {name}
    </Link>
  );
}

export default function EnteredReportPage() {
  const { filters, set, place, period } = useReport("by", "merchantId", "enteredBy", "page");
  const by = (filters.by || "day") as EnteredBy;
  const query = useQuery({ ...enteredReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const total: Row | undefined = data?.total;

  const list = (row: Row, part: { source?: EntrySource; notStored?: boolean } = {}) =>
    listHref(
      enteredList(
        { ...filters, ...place, by },
        { ...(row.key !== undefined && { key: row.key }), ...part },
      ),
    );
  /** مصدر لم يدخل منه شيء لا عمود له */
  const sources = ENTRY_SOURCES.filter((source) => total?.[source]);
  const columns: ReportColumn<Row>[] = [
    { label: ENTERED_BY[by], cell: (row) => <Name row={row} by={by} filters={filters} /> },
    ...(by === "day" || data?.items[0]?.days.length === 1
      ? []
      : [
          {
            label: "يوماً بيوم",
            cell: ({ days }: Row) =>
              days && <DayBars from={dayOfText(filters.from)} values={days} />,
          },
        ]),
    { label: "كل ما أُدخل", cell: (row) => <Count value={row.total} href={list(row)} /> },
    ...sources.map((source) => ({
      label: ENTRY_SOURCE_LABELS[source],
      cell: (row: Row) => <Count value={row[source]} href={list(row, { source })} />,
    })),
    {
      label: "لم تدخل المخزن",
      cell: (row) => <Count value={row.notStored} href={list(row, { notStored: true })} />,
    },
  ];
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="entered"
      filters={filters}
      onChange={ask}
      headline={
        total && {
          value: formatNumber(total.total),
          label: "شحنة أُدخلت",
          figures: [
            ...sources.slice(0, 3).map((source) => ({
              label: ENTRY_SOURCE_LABELS[source],
              value: formatNumber(total[source]),
              href: list(total, { source }),
            })),
            {
              label: "لم تدخل المخزن",
              value: formatNumber(total.notStored),
              href: list(total, { notStored: true }),
            },
          ],
        }
      }
      choices={
        <>
          <ByPicker value={by} labels={ENTERED_BY} onChange={(chosen) => ask({ by: chosen })} />
          <OnlyMerchant id={filters.merchantId} onClear={() => ask({ merchantId: "" })} />
          <OnlyPerson id={filters.enteredBy} onClear={() => ask({ enteredBy: "" })} />
        </>
      }
      countedBy={`كل شحنة تُعدّ بيوم إضافتها، ${period}، وفي الفرع الذي خرجت منه. و«لم تدخل المخزن» حالها الآن.`}
    >
      {data && by === "day" && data.items.length > 1 && (
        <DayColumns
          title="المدخل كل يوم"
          days={data.items.map((row) => ({
            ...{ day: row.name, value: row.total, href: list(row) },
            note: row.notStored > 0 ? `لم تدخل المخزن ${formatNumber(row.notStored)}` : undefined,
          }))}
        />
      )}
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={columns}
            // أحدث يوم أولاً، والرسم فوقه يمشي مع الأيام
            rows={by === "day" ? data.items.toReversed() : data.items}
            keyOf={({ key }) => key ?? "none"}
            total={total}
          />
        )}
        {data && by !== "day" && (
          <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />
        )}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لم تُدخل شحنة في هذه الأيام."
        />
      </Panel>
    </ReportPage>
  );
}
