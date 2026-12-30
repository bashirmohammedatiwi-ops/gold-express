"use client";

import { can, FOLLOW_UP_KINDS, FOLLOW_UPS, onlyReads, toLatinDigits } from "@dahab/shared";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  ListState,
  LoadMore,
  Notice,
  Panel,
  PanelTitle,
  Strip,
  Toggle,
} from "@/components/ui";
import { SilentCarriers } from "@/features/carriers/silent-carriers";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { followUpBoardQuery, followUpsQuery } from "@/lib/work-queries";
import { BoardHeadline, TaskRows, TeamPanel } from "./board-panels";

const FIRST = 20;

export function FollowUpBoardView() {
  const me = useMe();
  const scope = useTicketScope();
  const [filters, setFilters] = useFilters("branchId", "kind");
  const branchId = toLatinDigits(filters.branchId.trim());
  const kind = FOLLOW_UP_KINDS.find((code) => code === filters.kind);
  const allowed = !!scope && can(me, "shipments.follow_up");
  const invalid =
    !!(filters.kind && !kind) ||
    !!(
      filters.branchId &&
      (!/^[1-9]\d*$/.test(branchId) ||
        Number(branchId) > 2147483647 ||
        (me.scope === "branch" && String(me.branchId) !== branchId))
    );
  if (!allowed || invalid)
    return (
      <Page narrow title="مهام المتابعة">
        <Notice tone="warn">
          <p role="alert">
            {!allowed
              ? "تعذّر التحقق من صلاحية المتابعة."
              : "تعذّر تطبيق فلاتر المتابعة ضمن نطاق عملك."}
          </p>
          {allowed && (
            <Button variant="secondary" onClick={() => setFilters({ branchId: "", kind: "" })}>
              إزالة الفلاتر
            </Button>
          )}
        </Notice>
      </Page>
    );
  return (
    <Board
      key={JSON.stringify([scope, branchId, kind])}
      scope={scope}
      branchId={branchId}
      kind={kind}
      change={setFilters}
    />
  );
}

function Board({
  scope,
  branchId,
  kind,
  change,
}: {
  scope: string;
  branchId: string;
  kind?: keyof typeof FOLLOW_UPS;
  change: (filters: { branchId?: string; kind?: string }) => void;
}) {
  const me = useMe();
  const client = useQueryClient();
  const filters = { branchId, kind: kind ?? "" };
  const summary = useQuery(followUpBoardQuery(branchId, scope, me.id));
  const base = followUpsQuery(filters, scope, me.id);
  const list = useInfiniteQuery(base);
  const [showsAll, setShowsAll] = useState(false);
  const failed = summary.isError || list.isError;
  const board = !failed && summary.isSuccess ? summary.data : undefined;
  const ready = !!board && list.isSuccess;
  const pages = ready ? list.data.pages : [];
  const tasks = pages.flatMap((page) => page.items);
  const paged = pages.length > 1;
  const shown = showsAll ? tasks : tasks.slice(0, FIRST);
  const refresh = () => {
    setShowsAll(false);
    void client.resetQueries({ queryKey: base.queryKey, exact: true });
    void summary.refetch();
  };
  const reset = () => change({ branchId: "", kind: "" });
  return (
    <Page
      title="مهام المتابعة"
      header={board && <BoardHeadline board={board} />}
      download={ready ? { name: "follow-ups", filters } : undefined}
      actions={
        !failed &&
        !onlyReads(me) && (
          <ButtonLink href="/follow-ups/task" variant="gold">
            {branchId || kind ? "خذ مهمة من دورك" : "خذ مهمة"}
          </ButtonLink>
        )
      }
    >
      {!branchId && !failed && <SilentCarriers />}
      <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelTitle
            aside={
              me.scope !== "branch" && (
                <BranchFilter value={branchId} onChange={(id) => change({ branchId: id })} />
              )
            }
          >
            المهام المفتوحة
          </PanelTitle>
          {(branchId || kind) && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3">
              <p className="text-sm text-muted">
                التصفية للقائمة فقط. سحب المهام حسب دورك في نطاق عملك.
              </p>
              <Button variant="secondary" onClick={reset}>
                إزالة الفلاتر
              </Button>
            </div>
          )}
          {board && (kind || board.kinds.length > 1) && (
            <div className="px-4 pb-2">
              <Strip>
                {FOLLOW_UP_KINDS.map((code) => {
                  const count = board.kinds.find((item) => item.kind === code)?.count ?? 0;
                  if (!count && code !== kind) return null;
                  return (
                    <Toggle
                      key={code}
                      pressed={kind === code}
                      onChange={(pressed) => change({ kind: pressed ? code : "" })}
                    >
                      {FOLLOW_UPS[code]}
                      <b className="ms-2 tabular-nums">{formatNumber(count)}</b>
                    </Toggle>
                  );
                })}
              </Strip>
            </div>
          )}
          {failed ? (
            <Notice tone="warn">
              <p role="alert">تعذّر تحديث المتابعة ضمن نطاق عملك. راجع الفلاتر أو أعد المحاولة.</p>
              <Button
                variant="secondary"
                onClick={refresh}
                busy={summary.isFetching || list.isFetching}
              >
                إعادة المحاولة
              </Button>
            </Notice>
          ) : (
            <>
              {paged && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-sand px-4 py-2">
                  <p className="text-sm text-muted">تتحدّث الأعداد فقط أثناء تصفّح عدة صفحات.</p>
                  <Button variant="secondary" onClick={refresh} disabled={list.isFetching}>
                    تحديث من البداية
                  </Button>
                </div>
              )}
              {ready && shown.length > 0 && (
                <TaskRows tasks={shown} reads={can(me, "shipments.read")} />
              )}
              {!board ? (
                <ListState query={summary} empty={false} emptyText="" />
              ) : (
                <ListState
                  query={list}
                  empty={tasks.length === 0}
                  emptyText={kind ? "لا مهام مفتوحة من هذا النوع." : "لا شحنة تحتاج اتصالاً."}
                />
              )}
              {ready &&
                (shown.length < tasks.length ? (
                  <div className="flex justify-center border-t border-line p-3">
                    <Button variant="quiet" onClick={() => setShowsAll(true)}>
                      اعرض الباقي
                    </Button>
                  </div>
                ) : (
                  <LoadMore query={list} />
                ))}
            </>
          )}
        </Panel>
        {board && <TeamPanel team={board.team} />}
      </div>
    </Page>
  );
}
