"use client";

import { can } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Trail } from "@/components/trail";
import { ListState, LoadMore, Panel, PanelTitle } from "@/components/ui";
import { BoxesToWitness } from "@/features/cash/absent-box";
import { BoxChecks } from "@/features/cash/box-checks";
import { BoxMoves } from "@/features/cash/box-moves";
import { FlagsPanel } from "@/features/cash/flags-panel";
import { OldCashPanel } from "@/features/cash/old-cash";
import { OwnBox } from "@/features/cash/own-box";
import { useFilters } from "@/lib/filters";
import { boxChecksQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";

/** المحاسب يجرد صندوقه، والمدير يرى الجرد والحركات */
export default function BoxPage() {
  const me = useMe();
  const [filters, setFilters] = useFilters("branchId", "check");
  const branchId = me.branchId ?? (Number(filters.branchId) || null);
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  const isOne = filters.check !== "";
  const query = useInfiniteQuery(boxChecksQuery(isOne ? { id: filters.check } : inBranch));
  const checks = query.data?.pages.flatMap((page) => page.items) ?? [];
  const mine = checks.filter(({ ownerId }) => ownerId === me.id);
  const list = (
    <>
      <BoxChecks checks={checks} />
      <ListState query={query} empty={checks.length === 0} emptyText="لا جرد بعد." />
      <LoadMore query={query} />
    </>
  );
  if (isOne) {
    return (
      <Page narrow title="جرد الصندوق">
        <Trail steps={[["كل الجرد", "/box"]]}>الجرد {filters.check}</Trail>
        <Panel>{list}</Panel>
      </Page>
    );
  }
  return (
    <Page
      narrow
      title="جرد الصندوق"
      download={{ name: "box-checks", filters: inBranch }}
      actions={
        <BranchFilter
          value={filters.branchId}
          onChange={(chosen) => setFilters({ branchId: chosen })}
        />
      }
    >
      {can(me, "cash.receive") && query.data && (
        <OwnBox
          open={mine.find(({ closedAt }) => closedAt === null)}
          last={mine.find(({ undone }) => !undone)}
        />
      )}
      {(can(me, "cash.receive") || can(me, "cash.approve")) && <OldCashPanel />}
      <BoxesToWitness />
      {branchId !== null && <FlagsPanel branchId={branchId} />}
      <Panel>
        <PanelTitle>الجرد السابق</PanelTitle>
        {list}
      </Panel>
      {branchId !== null && can(me, "money.read") && !can(me, "cash.receive") && (
        <BoxMoves branchId={branchId} />
      )}
    </Page>
  );
}
