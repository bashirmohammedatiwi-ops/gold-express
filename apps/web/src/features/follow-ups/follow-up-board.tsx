"use client";

import { can, FOLLOW_UPS, type FollowUp, type FollowUpBoard } from "@dahab/shared";
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Button,
  ButtonLink,
  Dot,
  type DotTone,
  Headline,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
  Strip,
  Toggle,
} from "@/components/ui";
import { SilentCarriers } from "@/features/carriers/silent-carriers";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { followUpBoardQuery, followUpsQuery } from "@/lib/work-queries";

const TONES: Partial<Record<FollowUp["kind"], DotTone>> = {
  courier_waiting: "bad",
  high_value: "warn",
  confirm_return: "return",
};

/** الأهم أول القائمة، وتُؤخذ المهام بالدور لا بالاختيار منها */
const FIRST = 20;

/** ما ينتظر المتابعة ومن يعمل عليه. الأهم أولاً، كما يأخذه الفريق */
export function FollowUpBoardView() {
  const [{ branchId, kind }, setFilters] = useFilters("branchId", "kind");
  const board = useQuery(followUpBoardQuery(branchId)).data;
  const list = useInfiniteQuery({
    ...followUpsQuery({ branchId, kind }),
    placeholderData: keepPreviousData,
  });
  const tasks = list.data?.pages.flatMap((page) => page.items) ?? [];
  const [showsAll, setShowsAll] = useState(false);
  const shown = showsAll ? tasks : tasks.slice(0, FIRST);
  return (
    <Page
      title="مهام المتابعة"
      header={board && <BoardHeadline board={board} />}
      download={{ name: "follow-ups", filters: { branchId, kind } }}
      actions={
        can(useMe(), "shipments.follow_up") && (
          <ButtonLink href="/follow-ups/task" variant="gold">
            خذ مهمة
          </ButtonLink>
        )
      }
    >
      <SilentCarriers />
      <div className="grid items-start gap-5 xl:grid-cols-[1.6fr_1fr]">
        <Panel>
          <PanelTitle
            aside={
              <BranchFilter value={branchId} onChange={(id) => setFilters({ branchId: id })} />
            }
          >
            تنتظر الاتصال
          </PanelTitle>
          {board && board.kinds.length > 1 && (
            <div className="px-4 pb-2">
              <Strip>
                {board.kinds.map(({ kind: code, count }) => (
                  <Toggle
                    key={code}
                    pressed={kind === code}
                    onChange={(pressed) => setFilters({ kind: pressed ? code : "" })}
                  >
                    {FOLLOW_UPS[code]}
                    <b className="ms-2 tabular-nums">{formatNumber(count)}</b>
                  </Toggle>
                ))}
              </Strip>
            </div>
          )}
          {tasks.length > 0 && (
            <Rows>
              {shown.map((task) => (
                <Row
                  key={task.id}
                  mark={<Dot tone={TONES[task.kind] ?? "brand"} />}
                  title={`${task.recipientName ?? "بلا اسم"}: ${FOLLOW_UPS[task.kind]}`}
                  detail={detailOf(task)}
                  aside={<span className="text-xs text-muted">{whoOrWhen(task)}</span>}
                  href={`/shipments/${task.number}`}
                />
              ))}
            </Rows>
          )}
          <ListState query={list} empty={tasks.length === 0} emptyText="لا شحنة تحتاج اتصالاً." />
          {shown.length < tasks.length ? (
            <div className="flex justify-center border-t border-line p-3">
              <Button variant="quiet" onClick={() => setShowsAll(true)}>
                اعرض الباقي
              </Button>
            </div>
          ) : (
            <LoadMore query={list} />
          )}
        </Panel>
        {board && <TeamPanel team={board.team} />}
      </div>
    </Page>
  );
}

function BoardHeadline({ board }: { board: FollowUpBoard }) {
  const { waiting, untaken, doneToday, promises } = board;
  return (
    <Headline
      value={formatNumber(waiting)}
      label="مهمة تنتظر الآن"
      figures={[
        { label: "أُنجزت اليوم", value: formatNumber(doneToday) },
        {
          label: "لم يأخذها أحد",
          value: formatNumber(untaken),
          note: "منذ نصف ساعة",
          isAlert: untaken > 0,
        },
        ...(promises.total > 0
          ? [
              {
                label: "مواعيد وفينا بها",
                value: `${formatNumber(promises.kept)} من ${formatNumber(promises.total)}`,
                note: "آخر 7 أيام",
              },
            ]
          : []),
      ]}
    />
  );
}

const detailOf = ({ branchName, areaName, merchantName, courierName, status }: FollowUp): string =>
  [
    [branchName, areaName].filter(Boolean).join(" "),
    merchantName,
    status === "out_for_delivery" ? `مع ${courierName ?? "شركة توصيل"}` : "في المخزن",
  ].join("، ");

function whoOrWhen({ holderName, nextAt }: FollowUp): string {
  if (holderName) return `عند ${holderName}`;
  return new Date(nextAt) > new Date() ? formatMoment(nextAt) : "";
}

const TeamPanel = ({ team }: { team: FollowUpBoard["team"] }) => (
  <Panel>
    <PanelTitle>الموظفون اليوم</PanelTitle>
    {team.length === 0 ? (
      <p className="px-5 pb-5 text-muted">لم يسجل أحد اتصالاً اليوم.</p>
    ) : (
      <Rows>
        {team.map(({ name, done, saved, calls, isBusy }) => (
          <Row
            key={name}
            mark={<Dot tone={isBusy ? "good" : "none"} />}
            title={name}
            detail={`أنهى ${formatNumber(done)}، منها ${formatNumber(saved)} بموعد أو عنوان. اتصالاته ${formatNumber(calls)}`}
            aside={<span className="text-xs text-muted">{isBusy ? "بيده مهمة" : ""}</span>}
          />
        ))}
      </Rows>
    )}
  </Panel>
);
