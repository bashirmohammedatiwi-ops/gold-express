"use client";

import type { SettlementRow, Settlements } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { ListState, Panel, textLink } from "@/components/ui";
import { BranchStatement } from "@/features/money-reports/branch-statement";
import {
  type BranchReview,
  branchReview,
  pending,
  sumBranches,
} from "@/features/money-reports/settlement-review";
import { ReportPage } from "@/features/reports/report-page";
import { type ReportColumn, ReportTable } from "@/features/reports/report-table";
import { useReport } from "@/features/reports/use-report";
import { queryString } from "@/lib/api";
import { amountText, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { settlementStatementQuery, settlementsQuery } from "@/lib/report-queries";

type Row = Omit<SettlementRow, "id"> & { id: number | null };

/** ما بين كل فرع والإدارة: كل الفروع، ثم كشف الفرع سطراً سطراً */
export default function SettlementsPage() {
  const me = useMe();
  const {
    filters: { review, ...chosen },
    set,
    period,
  } = useReport("review");
  const choice = branchReview(review);
  const filters = { ...chosen, branchId: chosen.branchId || String(me.branchId ?? "") };
  const isOne = filters.branchId !== "";
  const query = useQuery({
    ...settlementsQuery(filters),
    placeholderData: undefined,
    enabled: !isOne,
  });
  const statement = useQuery({
    ...settlementStatementQuery(filters),
    placeholderData: undefined,
    enabled: isOne,
  });
  const { data } = query;
  const all = data?.items ?? [];
  const groups = { all, sent: all.filter(pending), missing: all.filter((row) => row.missing > 0) };
  const rows = groups[choice];
  const choices = [
    ["all", "كل الفروع"],
    ["sent", "في الطريق"],
    ["missing", "نقص عند الاستلام"],
  ] as const;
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
          key={[filters.branchId, filters.from, filters.to].join("/")}
          query={statement}
          review={review === "extra" ? "extra" : choice}
          onReview={(next) => set({ review: next === "all" ? "" : next })}
          {...(me.branchId === null
            ? { back: `/reports/settlements${queryString({ ...chosen, branchId: "" })}` }
            : {})}
        />
      ) : (
        <Panel>
          {data && data.items.length > 0 && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <h2 className="text-base">متابعة الفروع</h2>
                <div className="flex flex-wrap gap-1 rounded-control bg-sand p-1">
                  {choices.map(([key, label]) => (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={choice === key}
                      onClick={() => set({ review: key === "all" ? "" : key })}
                      className="flex min-h-11 items-center gap-1.5 rounded-field px-2 text-xs font-semibold text-muted aria-pressed:bg-panel aria-pressed:text-link aria-pressed:shadow-sm sm:px-4"
                    >
                      {label}
                      <span className="tabular-nums">{formatNumber(groups[key].length)}</span>
                    </button>
                  ))}
                </div>
              </div>
              {choice !== "all" && (
                <div
                  aria-live="polite"
                  className="border-t border-line px-4 py-3 text-sm text-muted"
                >
                  {rows.length
                    ? "الجدول يجمع حركات الفروع المعروضة. أرقام الأعلى والتنزيل لكل الفروع في النطاق."
                    : "لا فروع بهذه الحالة في الفترة المحددة."}
                </div>
              )}
              {rows.length > 0 && (
                <ReportTable
                  columns={columnsOf(
                    (id, review) =>
                      `/reports/settlements${queryString({ ...chosen, branchId: id, review })}`,
                  )}
                  rows={rows as Row[]}
                  keyOf={({ id }) => id ?? 0}
                  total={{
                    id: null,
                    name: "",
                    regionName: null,
                    ...(choice === "all" ? data.total : sumBranches(rows)),
                  }}
                />
              )}
            </>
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

function columnsOf(hrefOf: (id: number, review?: BranchReview) => string): ReportColumn<Row>[] {
  const amount = (
    label: string,
    of: (row: Row) => number | null,
    review?: BranchReview,
  ): ReportColumn<Row> => ({
    label,
    cell: (row) => {
      const value = of(row);
      if (value === 0) return null;
      const text = <span className="tabular-nums">{amountText(value)}</span>;
      return row.id === null ? (
        text
      ) : (
        <Link href={hrefOf(row.id, review)} className={textLink}>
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
    amount("في الطريق", ({ onTheWay }) => onTheWay, "sent"),
    amount("نقص عند الاستلام", ({ missing }) => missing, "missing"),
  ];
}
