"use client";

import { can } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Dot, ListState, LoadMore, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { BoxesToWitness } from "@/features/cash/absent-box";
import { BoxMoves } from "@/features/cash/box-moves";
import { FlagsPanel } from "@/features/cash/flags-panel";
import { MoneyTabs } from "@/features/cash/money-tabs";
import { OldCashPanel } from "@/features/cash/old-cash";
import { OwnBox } from "@/features/cash/own-box";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { boxChecksQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

/** المحاسب يجرد صندوقه، والمدير يرى الجرد والحركات */
export default function BoxPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId");
  const branchId = me.branchId ?? (Number(filters.branchId) || null);
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  const query = useInfiniteQuery(boxChecksQuery(inBranch));
  const checks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const mine = checks.filter(({ ownerId }) => ownerId === me.id);
  return (
    <Page
      narrow
      title="جرد الصندوق"
      header={<MoneyTabs />}
      download={{ name: "box-checks", filters: inBranch }}
      actions={
        <BranchFilter
          value={filters.branchId}
          onChange={(chosen) => setFilters({ branchId: chosen })}
        />
      }
    >
      {can(me, "cash.receive") && query.data && (
        <OwnBox open={mine.find(({ closedAt }) => closedAt === null)} last={mine[0]} />
      )}
      {(can(me, "cash.receive") || can(me, "cash.approve")) && <OldCashPanel />}
      <BoxesToWitness />
      {branchId !== null && <FlagsPanel branchId={branchId} />}
      <Panel>
        <PanelTitle>الجرد السابق</PanelTitle>
        <Rows>
          {checks.map((check) => (
            <Row
              key={check.id}
              mark={<Dot tone={check.difference === 0 ? "good" : "bad"} />}
              title={`${check.ownerName}، ${check.branchName ?? "الإدارة العامة"}`}
              detail={`${formatMoment(check.checkedAt)}${check.note ? `. ${check.note}` : ""}`}
              aside={
                <span className="text-end tabular-nums">
                  <b className="block">{formatNumber(check.counted)}</b>
                  <span className="text-xs text-muted">
                    {check.difference === 0
                      ? "مطابق"
                      : `${check.difference < 0 ? "ناقص" : "زائد"} ${formatNumber(Math.abs(check.difference))}`}
                  </span>
                </span>
              }
            />
          ))}
        </Rows>
        <ListState query={query} empty={checks.length === 0} emptyText="لا جرد بعد." />
        <LoadMore query={query} />
      </Panel>
      {branchId !== null && can(me, "money.read") && <BoxMoves branchId={branchId} />}
    </Page>
  );
}
