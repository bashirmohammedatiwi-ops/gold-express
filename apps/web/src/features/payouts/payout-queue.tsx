"use client";

import {
  can,
  type Me,
  PAYOUT_STATUS_LABELS,
  PAYOUT_VIEW_CODES,
  PAYOUT_VIEW_LABELS,
  type Payout,
  type PayoutCounts,
  type PayoutView,
} from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  type DotTone,
  Headline,
  ListState,
  LoadMore,
  Panel,
  Pick,
  Picks,
  Toggle,
  WorkColumns,
} from "@/components/ui";
import { AdvancesToPay } from "@/features/advances/advances-to-pay";
import { useFilters } from "@/lib/filters";
import { formatDeadline, formatMoment, formatNumber } from "@/lib/format";
import { payoutCountsQuery, payoutsQuery } from "@/lib/money-queries";
import { useMe } from "@/lib/queries";
import { useChosen } from "@/lib/use-chosen";
import { NewPayoutDialog } from "./new-payout-dialog";
import { PayoutWork } from "./payout-work";

/** أول خطوة لها دفعات تنتظر هذا المستخدم: المحاسب يراجع ويسلّم، وغيره يوافق */
function firstView(me: Me["user"], counts: PayoutCounts | undefined): PayoutView {
  const mine = can(me, "payouts.prepare") ? (["review", "hand"] as const) : (["approve"] as const);
  return mine.find((code) => counts && counts[code] > 0) ?? mine[0];
}

/** دفعات التجار من الطلب إلى الاستلام. الأقرب موعداً أولاً، ومفتوح وحده */
export function PayoutQueue() {
  const me = useMe();
  const [filters, setFilters] = useFilters("view", "branchId", "id");
  const [adding, setAdding] = useState(false);
  const counting = useQuery(payoutCountsQuery(filters.branchId));
  const counts = counting.data;
  const asked = PAYOUT_VIEW_CODES.find((code) => code === filters.view);
  const view = asked ?? firstView(me, counts);
  const shown = { view, branchId: filters.branchId };
  const query = useInfiniteQuery({
    ...payoutsQuery(shown),
    enabled: asked !== undefined || !counting.isPending,
    placeholderData: keepPreviousData,
  });
  const payouts = query.data?.pages.flatMap((page) => page.items) ?? [];
  // ما يستطيع الموافقة عليه الآن يُفتح قبل ما ينتظر غيره
  const [first] = payouts.toSorted((a, b) => isMine(b) - isMine(a));
  const chosen = useChosen({
    asked: Number(filters.id) || undefined,
    list: JSON.stringify(shown),
    first: query.isPlaceholderData ? undefined : first?.id,
    // ما قُرر فيه يخرج من القائمة، ويُفتح التالي
    isGone: (id) => !payouts.some((payout) => payout.id === id),
  });
  const many = me.scope !== "branch";
  return (
    <Page
      title="دفع التجار"
      download={{ name: "payouts", filters: shown }}
      header={counts && <Totals counts={counts} />}
      actions={
        can(me, "payouts.prepare") && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            دفعة جديدة
          </Button>
        )
      }
    >
      <AdvancesToPay branchId={filters.branchId} />
      <div className="flex flex-wrap gap-2.5">
        {PAYOUT_VIEW_CODES.map((code) => (
          <Toggle
            key={code}
            pressed={code === view}
            onChange={() => setFilters({ view: code, id: "" })}
          >
            {PAYOUT_VIEW_LABELS[code]}
            {code !== "done" && counts && (
              <b className="ms-2 tabular-nums">{formatNumber(counts[code])}</b>
            )}
          </Toggle>
        ))}
        <BranchFilter
          value={filters.branchId}
          onChange={(branchId) => setFilters({ branchId, id: "" })}
        />
      </div>
      {payouts.length > 0 || filters.id ? (
        <WorkColumns
          current={payouts.find(({ id }) => id === chosen)?.merchantName}
          list={
            <Panel>
              <Picks label="الدفعات">
                {payouts.map((payout) => (
                  <Pick
                    key={payout.id}
                    tone={toneOf(payout)}
                    title={payout.merchantName}
                    detail={detailOf(payout, many)}
                    aside={<b className="text-sm">{formatNumber(payout.amount)}</b>}
                    chosen={payout.id === chosen}
                    onPick={() => setFilters({ id: String(payout.id) })}
                  />
                ))}
              </Picks>
              <LoadMore query={query} />
            </Panel>
          }
        >
          {chosen && <PayoutWork key={chosen} id={chosen} onDone={() => setFilters({ id: "" })} />}
        </WorkColumns>
      ) : (
        <Panel>
          <ListState query={query} empty emptyText="لا شيء هنا الآن." />
        </Panel>
      )}
      {adding && (
        <NewPayoutDialog
          onDone={(id) => {
            setAdding(false);
            // ما أعدّه المحاسب راجعه، فينتظر الموافقة
            setFilters({ view: "approve", id: String(id) });
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </Page>
  );
}

const isMine = ({ status, actions }: Payout): number =>
  Number(status !== "reviewed" || actions.includes("approve"));

function toneOf({ status, dueAt }: Payout): DotTone {
  if (status === "paid") return "good";
  if (status === "rejected" || status === "cancelled") return "none";
  return new Date(dueAt) < new Date() ? "bad" : "warn";
}

function detailOf(payout: Payout, withBranch: boolean): string {
  const { status, dueAt, paidAt, createdAt } = payout;
  const isEnded = status === "paid" || status === "rejected" || status === "cancelled";
  const state = isEnded
    ? `${PAYOUT_STATUS_LABELS[status]}، ${formatMoment(paidAt ?? createdAt)}`
    : status === "out"
      ? `مع ${payout.carrierName}`
      : payout.ownerBy
        ? "تنتظر تأكيد التاجر"
        : formatDeadline(dueAt);
  return withBranch ? `${payout.branchName}، ${state}` : state;
}

const Totals = ({ counts }: { counts: PayoutCounts }) => (
  <Headline
    value={formatNumber(counts.approve)}
    label="دفعة تنتظر الموافقة"
    figures={(["review", "hand"] as const).map((code) => ({
      label: PAYOUT_VIEW_LABELS[code],
      value: formatNumber(counts[code]),
    }))}
  />
);
