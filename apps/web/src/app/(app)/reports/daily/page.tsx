"use client";

import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  type DailyReport,
  enteredList,
  TODAY_PROGRESS_LABEL,
  todayProgress,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, textLink } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import { Count, type ReportColumn, ReportTable, ShareBar } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { queryString } from "@/lib/api";
import { formatDate, formatNumber, formatShare, formatWeekday } from "@/lib/format";
import { dailyReportQuery } from "@/lib/report-queries";

type Row = DailyReport["total"] & { day?: string };

export default function DailyReportPage() {
  const { filters, set, place, period } = useReport();
  const query = useQuery(dailyReportQuery(filters));
  const { data } = query;
  const total = data?.total;
  const at = { atBranchId: place.branchId, regionId: place.regionId };
  const days = ({ day }: Row) => ({ from: day ?? filters.from, to: day ?? filters.to });
  const columns: ReportColumn<Row>[] = [
    {
      label: "اليوم",
      cell: (r) =>
        r.day && (
          <Link
            className={textLink}
            href={`/reports/stages${queryString({ ...filters, ...days(r) })}`}
          >
            {formatDate(r.day)}
            <span className="block text-xs font-normal text-muted">{formatWeekday(r.day)}</span>
          </Link>
        ),
    },
    {
      label: "المدخلات",
      cell: (r) => (
        <Count
          value={r.created}
          href={listHref(enteredList({ ...place, ...days(r), by: "day" }, {}))}
        />
      ),
    },
    { label: "خرجت", cell: (r) => <Count value={r.outForDelivery} /> },
    { label: "سُلّمت منها", cell: (r) => <Count value={r.deliveredOfOut} /> },
    { label: TODAY_PROGRESS_LABEL, cell: (r) => <ShareBar value={todayProgress(r)} /> },
    {
      label: "الناجح",
      cell: (r) => (
        <Count
          value={r.delivered}
          href={listHref({ ...at, deliveredFrom: days(r).from, deliveredTo: days(r).to })}
        />
      ),
    },
    ...(total?.forced
      ? [{ label: "منه بقرار المدير", cell: (r: Row) => <Count value={r.forced} /> }]
      : []),
    { label: "لم تنجح", cell: (r) => <Count value={r.failed} /> },
    {
      label: "الراجع للتاجر",
      cell: (r) => (
        <Count
          value={r.returned}
          href={listHref({
            ...at,
            status: "returned",
            movedFrom: days(r).from,
            movedTo: days(r).to,
          })}
        />
      ),
    },
    { label: ATTEMPT_SUCCESS_LABEL, cell: (r) => <ShareBar value={attemptSuccess(r)} /> },
  ];

  return (
    <ReportPage
      name="daily"
      filters={filters}
      onChange={set}
      headline={
        total && {
          value: formatNumber(total.delivered),
          label: "طلباً سُلّم خلال الفترة",
          figures: [
            { label: "المدخلات", value: formatNumber(total.created) },
            { label: "الراجع للتاجر", value: formatNumber(total.returned) },
            { label: ATTEMPT_SUCCESS_LABEL, value: formatShare(attemptSuccess(total)) },
          ],
        }
      }
      countedBy={`${period} بتوقيت بغداد. يُحسب الإنجاز حسب يوم الخروج، والناجح حسب يوم التسليم. اضغط على التاريخ لمقارنة الفروع.`}
    >
      <Panel>
        {data && (
          <ReportTable<Row>
            columns={columns}
            rows={data.items}
            total={total}
            keyOf={(row) => row.day ?? "total"}
          />
        )}
        <ListState query={query} empty={false} emptyText="" />
      </Panel>
    </ReportPage>
  );
}
