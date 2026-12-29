"use client";

import {
  ARRIVED_SHARE_LABEL,
  arrivedShare,
  DATE_BASES,
  DATE_BASIS_CODES,
  type DateBasis,
  OUTCOMES,
  OUTCOMES_BY,
  OUTCOMES_SORTS,
  type Outcome,
  type OutcomesBy,
  type OutcomesRow,
  outcomesList,
  outcomesOn,
} from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { LabelOptions } from "@/components/choices";
import { FilterSelect, ListState, Panel } from "@/components/ui";
import { BasisPicker } from "@/features/reports/report-filters";
import { ReportPage } from "@/features/reports/report-page";
import { Pager } from "@/features/reports/report-pager";
import { Count, type ReportColumn, ReportTable, ShareBar } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { listHref } from "@/features/shipments/list-filters";
import { formatNumber, formatShare } from "@/lib/format";
import { outcomesReportQuery } from "@/lib/report-queries";

/** صف المجموع لا مفتاح له: كل ما في التقرير */
type Row = Omit<OutcomesRow, "key"> & { key?: string | null };

export default function OutcomesReportPage() {
  const { filters, set, period } = useReport("basis", "by", "sort", "page");
  const basis = (filters.basis || "created") as DateBasis;
  const by = (filters.by || "governorate") as OutcomesBy;
  const query = useQuery({ ...outcomesReportQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;

  const count = (row: Row, value: number, outcome?: Outcome) => (
    <Count
      value={value}
      href={listHref(
        outcomesList(
          { ...filters, basis, by },
          { ...("key" in row && { key: row.key ?? null }), ...(outcome && { outcome }) },
        ),
      )}
    />
  );
  const columns: ReportColumn<Row>[] = [
    {
      label: OUTCOMES_BY[by],
      cell: ({ name, note }) => (
        <>
          {name}
          {note && <span className="block text-xs font-normal text-muted">{note}</span>}
        </>
      ),
    },
    { label: "كل الشحنات", cell: (row) => count(row, row.total) },
    ...outcomesOn(basis).map((outcome) => ({
      label: OUTCOMES[outcome],
      cell: (row: Row) => count(row, row[outcome], outcome),
    })),
    { label: ARRIVED_SHARE_LABEL, cell: (row) => <ShareBar value={arrivedShare(row)} /> },
  ];
  const total: Row | undefined = data && { name: "", note: null, ...data.total };
  /** تغيير السؤال يعيد إلى أول صفحة */
  const ask = (change: Parameters<typeof set>[0]) => set({ page: "", ...change });
  return (
    <ReportPage
      name="outcomes"
      filters={filters}
      onChange={ask}
      headline={
        total && {
          value: formatShare(arrivedShare(total)),
          label: "وصل إلى الزبون مما انتهى أمره",
          figures: (["delivered", "partial", "returned", "failed"] as const)
            .filter((outcome) => outcomesOn(basis).includes(outcome))
            .map((outcome) => ({ label: OUTCOMES[outcome], value: formatNumber(total[outcome]) })),
        }
      }
      choices={
        <>
          <BasisPicker
            value={basis}
            bases={DATE_BASIS_CODES}
            onChange={(chosen) => ask({ basis: chosen })}
          />
          <FilterSelect
            label="التقسيم"
            value={by}
            onChange={({ target }) => ask({ by: target.value })}
          >
            {Object.entries(OUTCOMES_BY).map(([code, label]) => (
              <option key={code} value={code}>
                لكل {label.replace(/^ال/, "")}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect
            label="الترتيب"
            value={filters.sort || "total"}
            onChange={({ target }) => ask({ sort: target.value })}
          >
            <LabelOptions labels={OUTCOMES_SORTS} />
          </FilterSelect>
        </>
      }
      countedBy={`كل شحنة تُعدّ ${DATE_BASES[basis].said}، ${period}. وحالها كما هي الآن، فقد تتغير بعد أن تنتهي.`}
    >
      <Panel>
        {data && data.items.length > 0 && (
          <ReportTable
            columns={columns}
            rows={data.items as Row[]}
            keyOf={({ key }) => key ?? "none"}
            total={total}
          />
        )}
        {data && <Pager page={filters.page} rows={data.rows} onChange={(page) => set({ page })} />}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا شحنات في هذه الأيام."
        />
      </Panel>
    </ReportPage>
  );
}
