"use client";

import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  COURIERS_BY,
  COURIERS_SORTS,
  type CouriersBy,
  type CouriersReport,
  type CouriersRow,
  courierList,
  dayOfText,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { LabelOptions } from "@/components/choices";
import { FilterSelect, ListState, Panel, textLink } from "@/components/ui";
import { CashDifferences } from "@/features/reports/cash-differences";
import { DayBars, DayColumns } from "@/features/reports/day-columns";
import { ByPicker, OnlyPerson } from "@/features/reports/report-filters";
import { ReportPage } from "@/features/reports/report-page";
import {
  Count,
  Median,
  Pager,
  type ReportColumn,
  ReportTable,
  ShareBar,
} from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { queryString } from "@/lib/api";
import { formatNumber, formatShare, namedDay } from "@/lib/format";
import { couriersReportQuery } from "@/lib/report-queries";

type Row = CouriersReport["total"] & Partial<CouriersRow>;

export default function CouriersReportPage() {
  const { filters, set, place, period } = useReport("by", "courierId", "sort", "page");
  const by = (filters.by || "courier") as CouriersBy;
  const query = useQuery({ ...couriersReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const total: Row | undefined = data?.total;
  const isOneDay = filters.from === filters.to;

  const alone = (courierId: string) =>
    `/reports/couriers${queryString({ ...filters, by: "day", sort: "", page: "", courierId })}`;
  const list = (row: Row, result: "delivered" | "failed") =>
    listHref(
      courierList(
        { ...filters, ...place, by },
        { ...(row.key !== undefined && { key: row.key }), result },
      ),
    );
  /** عمودا الساعات وفروق النقد لا يُعرضان حيث لا معنى لهما أو لا يراهما هذا المستخدم */
  const hasHours = by === "courier" || filters.courierId !== "";
  const hasDifferences = total?.differences !== null;
  const columns: ReportColumn<Row>[] = [
    {
      label: COURIERS_BY[by],
      cell: ({ key = "", name = "", note }) =>
        by === "day" ? (
          namedDay(name)
        ) : (
          <>
            <Link href={alone(key)} className={textLink}>
              {name}
            </Link>
            {note && <span className="block text-xs font-normal text-muted">{note}</span>}
          </>
        ),
    },
    ...(by === "courier" && !isOneDay
      ? [
          {
            label: "المسلّم يوماً بيوم",
            cell: ({ days }: Row) =>
              days && <DayBars from={dayOfText(filters.from)} values={days} />,
          },
        ]
      : []),
    ...(filters.courierId
      ? []
      : [
          {
            label: by === "day" ? "مندوبون عملوا" : "أيام عمله",
            cell: ({ worked }: Row) => worked !== undefined && formatNumber(worked),
          },
        ]),
    {
      label: "سُلّمت",
      cell: (row) => <Count value={row.delivered} href={list(row, "delivered")} />,
    },
    { label: "لم تنجح", cell: (row) => <Count value={row.failed} href={list(row, "failed")} /> },
    { label: ATTEMPT_SUCCESS_LABEL, cell: (row) => <ShareBar value={attemptSuccess(row)} /> },
    ...(hasHours
      ? [
          {
            label: "ساعات التسليم",
            cell: ({ hours }: Row) => hours && <Median {...hours} unit="hour" />,
          },
        ]
      : []),
    ...(hasDifferences
      ? [
          {
            label: "فروق النقد",
            cell: ({ key, differences }: Row) => (
              <Count
                value={differences ?? 0}
                href={by === "courier" && key ? `${alone(key)}#differences` : undefined}
              />
            ),
          },
        ]
      : []),
  ];
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="couriers"
      filters={filters}
      onChange={ask}
      headline={
        total && {
          value: formatShare(attemptSuccess(total)),
          label: `${ATTEMPT_SUCCESS_LABEL} في كل الزيارات`,
          figures: [
            { label: "سُلّمت", value: formatNumber(total.delivered) },
            { label: "لم تنجح", value: formatNumber(total.failed) },
            ...(hasDifferences
              ? [{ label: "فروق النقد", value: formatNumber(total.differences ?? 0) }]
              : []),
          ],
        }
      }
      choices={
        <>
          <ByPicker value={by} labels={COURIERS_BY} onChange={(chosen) => ask({ by: chosen })} />
          {by === "courier" && (
            <FilterSelect
              label="الترتيب"
              value={filters.sort || "delivered"}
              onChange={({ target }) => ask({ sort: target.value })}
            >
              <LabelOptions labels={COURIERS_SORTS} />
            </FilterSelect>
          )}
          <OnlyPerson id={filters.courierId} onClear={() => ask({ courierId: "", by: "" })} />
        </>
      }
      countedBy={`كل زيارة تُعدّ بيوم نتيجتها، ${period}. من زار زبوناً مرتين له زيارتان، وفي القائمة شحنة واحدة. و«فروق النقد» عدد المرات التي بقي فيها فرق بعد عدّ نقده.`}
    >
      {data && by === "day" && data.items.length > 1 && (
        <DayColumns
          title="المسلّم كل يوم"
          days={data.items.map((row) => ({
            ...{ day: row.name, value: row.delivered, href: list(row, "delivered") },
            note: `لم تنجح ${formatNumber(row.failed)}، ${ATTEMPT_SUCCESS_LABEL} ${formatShare(attemptSuccess(row))}`,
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
        {data && by === "courier" && (
          <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />
        )}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا زيارة في هذه الأيام."
        />
      </Panel>
      {filters.courierId && hasDifferences && (
        <CashDifferences filters={filters} courierId={filters.courierId} />
      )}
    </ReportPage>
  );
}
