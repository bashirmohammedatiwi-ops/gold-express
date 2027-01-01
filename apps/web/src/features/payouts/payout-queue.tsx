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
  toLatinDigits,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  type DotTone,
  ListState,
  LoadMore,
  Notice,
  Panel,
  Pick,
  Picks,
  Strip,
  Toggle,
  WorkColumns,
} from "@/components/ui";
import { AdvancesToPay } from "@/features/advances/advances-to-pay";
import { useFilters } from "@/lib/filters";
import { formatDeadline, formatMoment, formatNumber } from "@/lib/format";
import { payoutCountsQuery, payoutsQuery } from "@/lib/money-queries";
import { cashBranch, useMoneyReader } from "@/lib/money-reader";
import { useChosen } from "@/lib/use-chosen";
import { NewPayoutDialog } from "./new-payout-dialog";
import { PayoutWork } from "./payout-work";

const EMPTY: Record<PayoutView, string> = {
  review: "لا طلب مال من تاجر ينتظر المراجعة.",
  approve: "لا دفعة تنتظر الموافقة.",
  hand: "لا دفعة جاهزة للتسليم.",
  done: "لم تنتهِ دفعة بعد.",
};

/** أول خطوة لها دفعات تنتظر هذا المستخدم: المحاسب يراجع ويسلّم، وغيره يوافق */
function firstView(me: Me["user"], counts: PayoutCounts | undefined): PayoutView {
  const mine = can(me, "payouts.prepare") ? (["review", "hand"] as const) : (["approve"] as const);
  return mine.find((code) => counts && counts[code] > 0) ?? mine[0];
}

/** دفعات التجار من الطلب إلى الاستلام. الأقرب موعداً أولاً، ومفتوح وحده */
export function PayoutQueue() {
  const reader = useMoneyReader();
  const params = useSearchParams();
  const [filters, setFilters] = useFilters("view", "branchId", "id");
  const branchId = cashBranch(reader.me, filters.branchId);
  const asked = PAYOUT_VIEW_CODES.find((code) => code === filters.view);
  const raw = toLatinDigits(filters.id.trim());
  const id = /^[1-9]\d*$/.test(raw) && Number(raw) <= 2147483647 ? Number(raw) : undefined;
  const invalid =
    (!!filters.view && !asked) ||
    (params.has("id") && !id) ||
    ["branchId", "view", "id"].some((key) => params.getAll(key).length > 1);
  if (!reader.scope || invalid || branchId === null) {
    return (
      <Page narrow title="حسابات التاجر">
        <Notice tone="warn">
          <p role="alert">
            {!reader.scope
              ? "تعذّر التحقق من جلسة العمل."
              : "تعذّر تطبيق رابط الدفعات ضمن نطاق عملك."}
          </p>
          {reader.scope && (
            <Button
              variant="secondary"
              onClick={() => setFilters({ id: "", view: "", branchId: "" })}
            >
              إزالة الفلاتر
            </Button>
          )}
        </Notice>
      </Page>
    );
  }
  return (
    <Queue
      key={JSON.stringify([reader.scope, branchId, asked])}
      {...{ reader, branchId, asked, id, setFilters }}
    />
  );
}

interface QueueProps {
  reader: ReturnType<typeof useMoneyReader>;
  branchId: string;
  asked: PayoutView | undefined;
  id: number | undefined;
  setFilters: (next: Partial<Record<"view" | "branchId" | "id", string>>) => void;
}

function Queue({ reader, branchId, asked, id, setFilters }: QueueProps) {
  const { me } = reader;
  const [adding, setAdding] = useState(false);
  const counting = useQuery({
    ...payoutCountsQuery(branchId, reader),
    retry: false,
    refetchOnMount: "always",
  });
  const counts =
    counting.isSuccess && counting.isFetchedAfterMount && !counting.isPaused
      ? counting.data
      : undefined;
  const view = asked ?? firstView(me, counts);
  const shown = { view, branchId };
  const query = useInfiniteQuery({
    ...payoutsQuery(shown, reader),
    enabled: !!counts,
    retry: false,
    refetchOnMount: "always",
    gcTime: 0,
  });
  const data =
    counts &&
    query.isSuccess &&
    !query.isPaused &&
    !query.isPlaceholderData &&
    query.isFetchedAfterMount
      ? query.data
      : undefined;
  const rows = data?.pages.flatMap((page) => page.items) ?? [];
  const branch = branchId
    ? Number(branchId)
    : me.scope === "branch"
      ? (me.branchId ?? undefined)
      : undefined;
  const mismatch = rows.some((row) => branch !== undefined && row.branchId !== branch);
  const ready = !!data && !mismatch;
  const payouts = ready ? rows : [];
  // ما يستطيع الموافقة عليه الآن يُفتح قبل ما ينتظر غيره
  const [first] = payouts.toSorted((a, b) => isMine(b) - isMine(a));
  const chosen = useChosen({
    asked: id,
    list: JSON.stringify(shown),
    first: first?.id,
    // ما قُرر فيه يخرج من القائمة، ويُفتح التالي
    isGone: (id) => !payouts.some((payout) => payout.id === id),
  });
  const selected = payouts.find((row) => row.id === chosen);
  const many = me.scope !== "branch";
  const failed =
    counting.isError || query.isError || counting.isPaused || query.isPaused || mismatch;
  const canAdd = can(me, "payouts.prepare");

  return (
    <Page
      title="حسابات التاجر"
      {...(ready && { download: { name: "payouts", filters: shown } })}
      actions={
        canAdd &&
        ready && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Plus aria-hidden className="size-4" />
            دفعة جديدة
          </Button>
        )
      }
    >
      {ready && <AdvancesToPay branchId={branchId} />}
      <div className="flex flex-wrap gap-2.5">
        <Strip>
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
        </Strip>
        {many && (
          <BranchFilter
            value={branchId}
            onChange={(branchId) => setFilters({ branchId, id: "" })}
          />
        )}
      </div>
      {failed ? (
        <Notice tone="warn">
          <p role="alert">
            {mismatch ? "لم تطابق الدفعات الفرع المحدد." : "تعذّر تحديث دفعات التجار ضمن نطاق عملك."}
          </p>
          <Button
            variant="secondary"
            busy={counting.isFetching || query.isFetching}
            onClick={() => (counts ? void query.refetch() : void counting.refetch())}
          >
            إعادة المحاولة
          </Button>
        </Notice>
      ) : !ready ? (
        <p role="status">جارٍ التحقق من الدفعات…</p>
      ) : payouts.length > 0 || id ? (
        <WorkColumns
          current={
            selected?.merchantName ?? (id && payouts.length ? `الدفعة رقم ${id}` : undefined)
          }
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
          {id && !selected && (
            <Notice tone="neutral">
              <p>الدفعة المطلوبة ليست ضمن الصفوف المعروضة.</p>
              <Button variant="secondary" onClick={() => setFilters({ id: "" })}>
                العودة إلى القائمة
              </Button>
            </Notice>
          )}
          {chosen && (
            <PayoutWork
              key={chosen}
              id={chosen}
              branchId={branch ?? selected?.branchId}
              onDone={() => setFilters({ id: "" })}
            />
          )}
        </WorkColumns>
      ) : (
        <Panel>
          <ListState query={query} empty emptyText={EMPTY[view]} />
        </Panel>
      )}
      {adding && canAdd && !failed && (
        <NewPayoutDialog
          onDone={(id, createdBranchId) => {
            setAdding(false);
            // ما أعدّه المحاسب راجعه، فينتظر الموافقة
            setFilters({
              view: "approve",
              id: String(id),
              branchId: branchId ? String(createdBranchId) : "",
            });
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
