"use client";

import {
  CALL_PARTIES,
  FOLLOW_UPS,
  type FollowUp,
  type FollowUpBoard,
  STATUS_LABELS,
} from "@dahab/shared";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Badge, Headline, Panel, PanelTitle, Rows } from "@/components/ui";
import { formatMoment, formatNumber, formatSpan } from "@/lib/format";

export function BoardHeadline({ board }: { board: FollowUpBoard }) {
  const { waiting, untaken, doneToday, promises } = board;
  return (
    <Headline
      value={formatNumber(waiting)}
      label="مهمة تنتظر الآن"
      figures={[
        {
          label: "لم يأخذها أحد",
          value: formatNumber(untaken),
          note: "منذ أكثر من نصف ساعة",
          isAlert: untaken > 0,
        },
        { label: "أُنجزت اليوم", value: formatNumber(doneToday) },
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

export function TeamPanel({ team }: { team: FollowUpBoard["team"] }) {
  const busy = team.filter((person) => person.isBusy).length;
  const total = team.reduce((sum, person) => sum + person.calls, 0);
  // لا يعيد الخادم معرّفات الموظفين، وقد يتطابق اسمان.
  const seen = new Map<string, number>();
  return (
    <Panel>
      <PanelTitle
        aside={
          team.length > 0 && <Badge tone="brand">بحوزتهم مهام الآن · {formatNumber(busy)}</Badge>
        }
      >
        الموظفون اليوم
      </PanelTitle>
      {team.length === 0 ? (
        <p className="px-5 pb-5 text-muted">لم يسجل أحد اتصالاً اليوم.</p>
      ) : (
        <>
          <div className="mx-5 flex flex-wrap items-center justify-between gap-2 rounded-control bg-sand px-3 py-2 text-sm">
            إجمالي الاتصالات <b className="text-lg tabular-nums">{formatNumber(total)}</b>
          </div>
          <Rows>
            {team.map(({ name, done, saved, calls, isBusy }) => {
              const index = seen.get(name) ?? 0;
              seen.set(name, index + 1);
              return (
                <li key={JSON.stringify([name, index])} className="grid gap-1.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <b className="wrap-anywhere">{name}</b>
                    {isBusy && <Badge tone="good">بيده مهمة</Badge>}
                  </div>
                  <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
                    <div className="flex gap-1">
                      <dt className="text-muted">اتصالاته</dt>
                      <dd className="font-bold">{formatNumber(calls)}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt className="text-muted">أنهى</dt>
                      <dd className="font-bold">{formatNumber(done)}</dd>
                    </div>
                    <div className="flex gap-1">
                      <dt className="text-muted">منها بموعد أو عنوان</dt>
                      <dd className="font-bold">{formatNumber(saved)}</dd>
                    </div>
                  </dl>
                </li>
              );
            })}
          </Rows>
        </>
      )}
    </Panel>
  );
}

function Timing({ task, now }: { task: FollowUp; now: number }) {
  if (task.holderName !== null)
    return (
      <>
        <Badge tone="brand">محجوزة</Badge>
        <span className="text-sm wrap-anywhere">عند {task.holderName}</span>
      </>
    );
  const elapsed = now - Date.parse(task.nextAt);
  const late = elapsed > 30 * 60_000;
  return (
    <>
      {elapsed < 0 ? (
        <Badge>لاحقاً</Badge>
      ) : late ? (
        <Badge tone="bad">متأخرة</Badge>
      ) : (
        <Badge tone="warn">حان وقتها</Badge>
      )}
      <time dateTime={task.nextAt} className="text-sm text-muted" title={formatMoment(task.nextAt)}>
        {late ? `تنتظر منذ ${formatSpan(Math.floor(elapsed / 60_000))}` : formatMoment(task.nextAt)}
      </time>
    </>
  );
}

export function TaskRows({ tasks, reads }: { tasks: FollowUp[]; reads: boolean }) {
  const now = Date.now();
  return (
    <Rows>
      {tasks.map((task) => {
        const { number, branchName, areaName, merchantName, courierName, status } = task;
        const statusText =
          status === "out_for_delivery" && courierName
            ? `مع ${courierName}`
            : STATUS_LABELS[status];
        const info = (
          <>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <strong className="group-hover:text-link">
                {task.recipientName ?? "بلا اسم"}: {FOLLOW_UPS[task.kind]}
              </strong>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Timing task={task} now={now} />
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              <bdi
                dir="ltr"
                className={
                  reads ? "font-semibold text-link tabular-nums" : "font-semibold tabular-nums"
                }
              >
                {number}
              </bdi>
              <span className="text-muted">
                {[branchName, areaName, merchantName, statusText].filter(Boolean).join(" · ")}
              </span>
              <span className="font-semibold">الاتصال مع {CALL_PARTIES[task.party]}</span>
            </div>
          </>
        );
        return (
          <li key={task.id} className="wrap-anywhere">
            {reads ? (
              <Link
                href={`/shipments/${number}`}
                prefetch={false}
                className="group flex items-center gap-2 py-3"
              >
                <div className="grid min-w-0 flex-1 gap-1.5">{info}</div>
                <ChevronLeft aria-hidden className="size-4 shrink-0 text-muted" />
              </Link>
            ) : (
              <div className="grid gap-1.5 py-3">{info}</div>
            )}
          </li>
        );
      })}
    </Rows>
  );
}
