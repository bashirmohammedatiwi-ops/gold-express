"use client";

import { ENTRY_KINDS, PROFIT_PART_CODES, PROFIT_PARTS, type ProfitLine } from "@dahab/shared";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { PaperLink } from "@/components/paper-link";
import { Trail } from "@/components/trail";
import { ListState, Pages, Panel, Table } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { profitLinesQuery } from "@/lib/report-queries";

const SIZE = 50;

/** آخر مستوى في الأرباح: كل شحنة وما ربحنا منها، أو كل كلفة لا تخص تاجراً */
export function ProfitLines({
  filters,
  trail,
  onPage,
}: {
  filters: Record<string, string>;
  trail: [string, string][];
  onPage: (page: string) => void;
}) {
  const query = useQuery({ ...profitLinesQuery(filters), placeholderData: keepPreviousData });
  const { data } = query;
  const parts = PROFIT_PART_CODES.filter(
    (part) => data && (data.total[part] !== 0 || data.items.some((line) => line[part] !== 0)),
  );
  const amounts = (row: Omit<ProfitLine, "at" | "kind" | "note" | "paper">) => (
    <>
      {parts.map((part) => (
        <td key={part} className="tabular-nums">
          {row[part] === 0 ? null : formatNumber(row[part])}
        </td>
      ))}
      <td className={clsx("font-bold tabular-nums", row.profit < 0 && "text-bad")}>
        {formatNumber(row.profit)}
      </td>
    </>
  );
  return (
    <>
      <Trail steps={trail}>{filters.merchantId ? (data?.name ?? "التاجر") : "بلا تاجر"}</Trail>
      <Panel>
        {data && data.count > 0 && !query.isPlaceholderData && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-line px-4 py-4">
            <div className="min-w-0">
              <p className="text-xs text-muted">صافي الربح (د.ع)</p>
              <p
                className={clsx(
                  "figure text-xl [overflow-wrap:anywhere]",
                  data.total.profit < 0 ? "text-bad" : "text-ink",
                )}
              >
                {formatNumber(data.total.profit)}
              </p>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2 border-s border-line ps-4">
              {parts
                .filter((part) => data.total[part] !== 0)
                .map((part) => (
                  <div key={part} className="text-xs text-muted">
                    {PROFIT_PARTS[part].label}
                    <b className="block text-sm text-ink tabular-nums">
                      {formatNumber(data.total[part])}
                    </b>
                  </div>
                ))}
            </div>
          </div>
        )}
        {data && data.items.length > 0 && (
          <Table
            head={[
              filters.merchantId ? "الشحنة" : "الحركة",
              "متى",
              ...parts.map((part) => PROFIT_PARTS[part].label),
              "الربح",
            ]}
            foot={
              data.count > 1 && (
                <tr>
                  <td>المجموع</td>
                  <td />
                  {amounts(data.total)}
                </tr>
              )
            }
          >
            {data.items.map((line) => (
              <tr key={`${line.paper?.kind}-${line.paper?.id}-${line.at}`}>
                <td className="min-w-40">
                  <PaperLink paper={line.paper}>
                    {line.paper?.kind === "shipment" ? line.paper.id : ENTRY_KINDS[line.kind]}
                  </PaperLink>
                  <span className="block text-xs text-muted">
                    {line.paper?.kind === "shipment" ? ENTRY_KINDS[line.kind] : line.note}
                  </span>
                </td>
                <td className="whitespace-nowrap">{formatMoment(line.at)}</td>
                {amounts(line)}
              </tr>
            ))}
          </Table>
        )}
        <ListState
          query={query}
          empty={data?.items.length === 0}
          emptyText="لا شيء في هذه الأيام."
        />
        {data && data.count > SIZE && (
          <Pages
            page={Number(filters.page) || 1}
            size={SIZE}
            total={data.count}
            onChange={(page) => onPage(String(page))}
          />
        )}
      </Panel>
    </>
  );
}
