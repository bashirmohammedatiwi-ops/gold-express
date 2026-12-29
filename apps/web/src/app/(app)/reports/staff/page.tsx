"use client";

import {
  calledList,
  enteredList,
  STAFF_SORTS,
  type StaffReport,
  type StaffRow,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { LabelOptions } from "@/components/choices";
import { FilterSelect, ListState, Panel, textLink } from "@/components/ui";
import { ReportPage } from "@/features/reports/report-page";
import {
  Count,
  Median,
  Pager,
  type ReportColumn,
  ReportTable,
} from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { queryString } from "@/lib/api";
import { formatNumber, formatSpan } from "@/lib/format";
import { staffReportQuery } from "@/lib/report-queries";

type Row = StaffReport["total"] & Partial<StaffRow>;

export default function StaffReportPage() {
  const { filters, set, place, period } = useReport("sort", "page");
  const query = useQuery({ ...staffReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const total: Row | undefined = data?.total;
  const { from, to } = filters;
  const columns: ReportColumn<Row>[] = [
    {
      label: "الموظف",
      cell: ({ key, name, note }) => (
        <>
          <Link
            href={`/reports/entered${queryString({ from, to, enteredBy: key })}`}
            className={textLink}
          >
            {name}
          </Link>
          {note && <span className="block text-xs font-normal text-muted">{note}</span>}
        </>
      ),
    },
    {
      label: "شحنات أدخلها",
      cell: ({ key, entered }) => (
        <Count
          value={entered}
          // المجموع لمن أدخلها موظف وحدهم، ولا شرط لهذا في القائمة
          href={key && listHref(enteredList({ from, to, ...place, by: "who" }, { key }))}
        />
      ),
    },
    { label: "اتصالاته", cell: ({ calls }) => <Count value={calls} /> },
    {
      label: "شحنات اتصل بشأنها",
      cell: ({ key, called }) => (
        <Count value={called} href={listHref(calledList({ from, to, ...place }, { who: key }))} />
      ),
    },
    { label: "تذاكر أنهاها", cell: ({ closed }) => <Count value={closed} /> },
    {
      label: "أول رد منه بعد",
      cell: ({ firstAnswer }) => <Median {...firstAnswer} unit="minute" />,
    },
  ];
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="staff"
      filters={filters}
      onChange={ask}
      headline={
        total && {
          value: formatNumber(total.entered),
          label: "شحنة أدخلها موظفونا",
          figures: [
            { label: "الاتصالات", value: formatNumber(total.calls) },
            { label: "تذاكر انتهت", value: formatNumber(total.closed) },
            {
              label: "أول رد بعد",
              value: total.firstAnswer.value === null ? "—" : formatSpan(total.firstAnswer.value),
            },
          ],
        }
      }
      choices={
        <FilterSelect
          label="الترتيب"
          value={filters.sort || "entered"}
          onChange={({ target }) => ask({ sort: target.value })}
        >
          <LabelOptions labels={STAFF_SORTS} />
        </FilterSelect>
      }
      countedBy={`الشحنة بيوم إضافتها، والاتصال بيومه، والتذكرة بيوم انتهائها، ${period}. «أول رد» من فتح التذكرة إلى أول من رد عليها، والليل محسوب: نصف الردود أسرع منه.`}
    >
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={columns}
            rows={data.items}
            keyOf={({ key = "" }) => key}
            total={total}
          />
        )}
        {data && <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا عمل مسجل في هذه الأيام."
        />
      </Panel>
    </ReportPage>
  );
}
