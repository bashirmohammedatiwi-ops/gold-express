"use client";

import type { SettlementRow, Settlements } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, textLink } from "@/components/ui";
import { BranchStatement } from "@/features/money-reports/branch-statement";
import { ReportPage } from "@/features/reports/report-page";
import { type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { queryString } from "@/lib/api";
import { amountText } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { settlementStatementQuery, settlementsQuery } from "@/lib/report-queries";

type Row = Omit<SettlementRow, "id"> & { id: number | null };

/** ما بين كل فرع والإدارة: كل الفروع، ثم كشف الفرع سطراً سطراً */
export default function SettlementsPage() {
  const me = useMe();
  const { filters: chosen, set, period } = useReport();
  const filters = { ...chosen, branchId: chosen.branchId || String(me.branchId ?? "") };
  const isOne = filters.branchId !== "";
  const query = useQuery({
    ...settlementsQuery(filters),
    placeholderData: keepPreviousData,
    enabled: !isOne,
  });
  const statement = useQuery({
    ...settlementStatementQuery(filters),
    placeholderData: keepPreviousData,
    enabled: isOne,
  });
  const { data } = query;
  return (
    <ReportPage
      name="settlements"
      filters={filters}
      file={isOne ? "report-settlements-statement" : "report-settlements"}
      onChange={set}
      headline={
        isOne
          ? statement.data && {
              value: amountText(statement.data.closing),
              label: "صافي ما أعطاه الفرع للإدارة (د.ع)",
              figures: [
                { label: "قبل هذه الأيام", value: amountText(statement.data.opening) },
                ...figuresOf(statement.data),
              ],
            }
          : data && {
              value: amountText(data.total.remitted),
              label: "ورّدته الفروع إلى الإدارة (د.ع)",
              figures: figuresOf(data).slice(1),
            }
      }
      countedBy={`كل نقل بيوم إرساله، ${period}. وما أُرسل ولم يُستلم بعد مكتوب «في الطريق».`}
    >
      {isOne ? (
        <BranchStatement
          query={statement}
          {...(me.branchId === null
            ? { back: `/reports/settlements${queryString({ ...chosen, branchId: "" })}` }
            : {})}
        />
      ) : (
        <Panel>
          {data && data.items.length > 0 && (
            <ReportTable
              columns={columnsOf(
                (id) => `/reports/settlements${queryString({ ...chosen, branchId: id })}`,
              )}
              rows={data.items as Row[]}
              keyOf={({ id }) => id ?? 0}
              total={{ id: null, name: "", regionName: null, ...data.total }}
            />
          )}
          <ListState
            query={query}
            empty={data?.items.length === 0}
            emptyText="لا توريد ولا تمويل في هذه الأيام."
          />
        </Panel>
      )}
    </ReportPage>
  );
}

const figuresOf = ({ total }: Pick<Settlements, "total">) => [
  { label: "ورّده الفرع", value: amountText(total.remitted) },
  { label: "أرسلته الإدارة", value: amountText(total.funded) },
  { label: "في الطريق", value: amountText(total.onTheWay) },
  ...(total.missing > 0
    ? [{ label: "نقص عند الاستلام", value: amountText(total.missing), isAlert: true }]
    : []),
];

function columnsOf(hrefOf: (id: number) => string): ReportColumn<Row>[] {
  const amount = (label: string, of: (row: Row) => number | null): ReportColumn<Row> => ({
    label,
    cell: (row) => {
      const value = of(row);
      if (value === 0) return null;
      const text = <span className="tabular-nums">{amountText(value)}</span>;
      return row.id === null ? (
        text
      ) : (
        <Link href={hrefOf(row.id)} className={textLink}>
          {text}
        </Link>
      );
    },
  });
  return [
    {
      label: "الفرع",
      cell: ({ name, regionName }) => (
        <>
          {name}
          {regionName && <span className="block text-xs font-normal text-muted">{regionName}</span>}
        </>
      ),
    },
    amount("ورّده الفرع", ({ remitted }) => remitted),
    amount("أرسلته الإدارة", ({ funded }) => funded),
    amount("في الطريق", ({ onTheWay }) => onTheWay),
    amount("نقص عند الاستلام", ({ missing }) => missing),
  ];
}
