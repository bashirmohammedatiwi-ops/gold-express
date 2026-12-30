"use client";

import { can } from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import { Trail } from "@/components/trail";
import { Button, ListState, LoadMore, Panel, PanelTitle } from "@/components/ui";
import { BoxesToWitness } from "@/features/cash/absent-box";
import { BoxChecks } from "@/features/cash/box-checks";
import { BoxMoves } from "@/features/cash/box-moves";
import { FlagsPanel } from "@/features/cash/flags-panel";
import { OldCashPanel } from "@/features/cash/old-cash";
import { OwnBox } from "@/features/cash/own-box";
import { useFilters } from "@/lib/filters";
import { boxChecksQuery } from "@/lib/money-queries";
import { cashBranch, useMoneyReader } from "@/lib/money-reader";

/** المحاسب يجرد صندوقه، والمدير يرى الجرد والحركات */
export default function BoxPage() {
  const reader = useMoneyReader();
  const { me, scope } = reader;
  const [filters, setFilters] = useFilters("branchId", "check");
  const filter = cashBranch(me, filters.branchId);
  const branchId = me.branchId ?? (filter ? Number(filter) : null);
  const inBranch: Record<string, number> = branchId === null ? {} : { branchId };
  const isOne = filters.check !== "";
  const enabled = !!scope && filter !== null;
  const key = JSON.stringify([scope, branchId, filters.check]);
  const query = useInfiniteQuery({
    ...boxChecksQuery(isOne ? { ...inBranch, id: filters.check } : inBranch, reader),
    enabled,
  });
  if (!enabled)
    return (
      <Page title="جرد الصندوق">
        <p role="alert">تعذّر التحقق من نطاق الفرع.</p>
        <Button onClick={() => setFilters({ branchId: "" })}>إزالة الفلتر</Button>
      </Page>
    );
  const checks = query.isSuccess ? query.data.pages.flatMap((page) => page.items) : [];
  const mine = checks.filter(({ ownerId }) => ownerId === me.id);
  const list = (
    <>
      <BoxChecks key={key} checks={checks} />
      <ListState query={query} empty={checks.length === 0} emptyText="لا جرد بعد." />
      {query.isSuccess && <LoadMore query={query} />}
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
      download={query.isSuccess ? { name: "box-checks", filters: inBranch } : undefined}
      actions={
        <BranchFilter value={filter} onChange={(chosen) => setFilters({ branchId: chosen })} />
      }
    >
      {can(me, "cash.receive") && query.isSuccess && (
        <OwnBox
          key={key}
          open={mine.find(({ closedAt }) => closedAt === null)}
          last={mine.find(({ undone }) => !undone)}
        />
      )}
      {(can(me, "cash.receive") || can(me, "cash.approve")) && query.isSuccess && (
        <OldCashPanel key={key} />
      )}
      {query.isSuccess && <BoxesToWitness key={key} />}
      {query.isSuccess && branchId !== null && <FlagsPanel key={key} branchId={branchId} />}
      <Panel>
        <PanelTitle>الجرد السابق</PanelTitle>
        {list}
      </Panel>
      {query.isSuccess &&
        branchId !== null &&
        can(me, "money.read") &&
        !can(me, "cash.receive") && <BoxMoves key={key} branchId={branchId} />}
    </Page>
  );
}
