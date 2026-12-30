"use client";

import {
  TRANSPORT_LEVELS,
  type TransportLevel,
  type TransportReport,
  type TransportRow,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { ListState, Panel, Toggle } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import { Count, Pager, type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { queryString } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { transportReportQuery } from "@/lib/report-queries";

type Row = TransportReport["total"] & Partial<TransportRow>;

export default function TransportReportPage() {
  const { filters, set, period } = useReport("by", "page");
  const level: TransportLevel = filters.by === "branch" ? "branch" : "route";
  const query = useQuery(transportReportQuery(filters));
  const { data } = query;
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  const total: Row | undefined = data?.total;
  return (
    <ReportPage
      name="transport"
      filters={filters}
      onChange={ask}
      headline={
        total && {
          value: formatNumber(total.cost),
          label: "كلفة الرحلات (د.ع)",
          figures: [
            { label: "الرحلات", value: formatNumber(total.trips) },
            { label: "للشحنة الواحدة (د.ع)", value: perShipment(total) },
            ...(total.uncosted > 0
              ? [{ label: "بلا كلفة", value: formatNumber(total.uncosted), isAlert: true }]
              : []),
          ],
        }
      }
      choices={
        <fieldset className="flex gap-2.5">
          <legend className="sr-only">الكلفة حسب</legend>
          {(["route", "branch"] as const).map((by) => (
            <Toggle key={by} pressed={by === level} onChange={() => ask({ by })}>
              {TRANSPORT_LEVELS[by]}
            </Toggle>
          ))}
        </fieldset>
      }
      countedBy={`كل رحلة بيوم انطلاقها، ${period}، وعلى الفرع الذي خرجت منه. الكلفة على الشركة، وليست ديناً بين الفروع. ما يُدفع منها يُكتب في المصروفات، وهناك يُطرح من الربح.`}
    >
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={columnsOf(level, filters, data.total)}
            rows={data.items as Row[]}
            keyOf={({ fromBranchId, toBranchId }) => `${fromBranchId}-${toBranchId}`}
            total={total}
          />
        )}
        {data && <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لم تنطلق رحلة في هذه الأيام."
        />
      </Panel>
    </ReportPage>
  );
}

const perShipment = ({ cost, shipments }: Pick<Row, "cost" | "shipments">) =>
  shipments === 0 ? "-" : formatNumber(Math.round(cost / shipments));

function columnsOf(
  level: TransportLevel,
  filters: Record<"from" | "to" | "regionId" | "branchId", string>,
  all: Pick<Row, "changed" | "uncosted">,
): ReportColumn<Row>[] {
  /** رحلات الصف. المجموع لا يُفتح: قد يجمع إقليماً كاملاً */
  const tripsOf = (row: Row, cost = "") =>
    row.fromBranchId
      ? `/trips${queryString({
          fromBranchId: row.fromBranchId,
          toBranchId: row.toBranchId ?? "",
          leftFrom: filters.from,
          leftTo: filters.to,
          cost,
        })}`
      : undefined;
  return [
    {
      label: level === "route" ? "المسار" : "الفرع",
      cell: (row) =>
        row.toBranchName ? `من ${row.fromBranchName} إلى ${row.toBranchName}` : row.fromBranchName,
    },
    { label: "الرحلات", cell: (row) => <Count value={row.trips} href={tripsOf(row)} /> },
    {
      label: "الشحنات",
      cell: (row) => (
        <>
          <Count value={row.shipments} />
          {row.outskirts > 0 && (
            <span className="block text-xs font-normal text-muted">
              للأطراف {formatNumber(row.outskirts)}
            </span>
          )}
        </>
      ),
    },
    {
      label: "الكلفة (د.ع)",
      cell: (row) => <b className="tabular-nums">{formatNumber(row.cost)}</b>,
    },
    {
      label: "للشحنة (د.ع)",
      cell: (row) => <span className="tabular-nums">{perShipment(row)}</span>,
    },
    // ما لم يحدث في هذه الأيام لا عمود له
    ...(all.changed > 0
      ? [
          {
            label: "غُيّرت كلفتها",
            cell: (row: Row) => <Count value={row.changed} href={tripsOf(row, "changed")} />,
          },
        ]
      : []),
    ...(all.uncosted > 0
      ? [
          {
            label: "بلا كلفة",
            cell: (row: Row) => <Count value={row.uncosted} href={tripsOf(row, "none")} isAlert />,
          },
        ]
      : []),
    ...(level === "branch"
      ? [
          {
            label: "دفعه على النقل (د.ع)",
            cell: (row: Row) => (
              <Count
                value={row.paid ?? 0}
                href={
                  row.fromBranchId
                    ? `/expenses${queryString({
                        ...{ branchId: row.fromBranchId, from: filters.from, to: filters.to },
                        ...{ by: "paid", status: "paid" },
                      })}`
                    : undefined
                }
              />
            ),
          },
        ]
      : []),
  ];
}
