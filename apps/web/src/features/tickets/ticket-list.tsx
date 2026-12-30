"use client";

import {
  can,
  TICKET_TOPICS,
  TICKET_VIEW_CODES,
  TICKET_VIEWS,
  type Ticket,
  type TicketCounts,
  type TicketView,
} from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { useEffect, useReducer } from "react";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  Button,
  ButtonLink,
  Dot,
  FilterSelect,
  ListState,
  LoadMore,
  Notice,
  Panel,
  Table,
  Toggle,
} from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe, useModuleIsOn } from "@/lib/queries";
import { OpenTicketButton } from "./open-ticket-dialog";
import { isLate, priorityOf, stateOf, toneOf } from "./ticket-text";
import { useTicketList } from "./use-ticket-list";

const EMPTY: Record<TicketView, string> = {
  mine: "لا تذكرة عندك الآن.",
  open: "لا تذكرة تنتظرنا.",
  waiting: "لا ننتظر رداً من أحد.",
  in_case: "لا تذكرة لها قضية مفتوحة.",
  bad: "لا تقييم سيئ ينتظر نظرك.",
  closed: "لا توجد تذاكر مغلقة.",
};

/** كل التذاكر بحسب على من الدور. الأقرب موعداً أولاً */
export function TicketList() {
  const me = useMe();
  const isAssisted = useModuleIsOn("assistant");
  const reviewsAssistant = isAssisted && me.scope === "company" && can(me, "tickets.work");
  const [filters, setFilters] = useFilters("view", "branchId", "topic", "late", "number");
  const { query, counts, issue, shown, view, paged, refresh } = useTicketList(filters);
  const { branchId, topic, late, number } = shown;
  const overall = !issue && !topic && !late && !number ? counts : undefined;
  const active = view === "mine" || view === "open";
  const ready = !issue && query.isSuccess && !query.isPlaceholderData;
  const refreshing = query.isFetching && !query.isFetchingNextPage;
  const tickets = ready ? query.data.pages.flatMap((page) => page.items) : [];
  const reset = () => setFilters({ view: "open", topic: "", branchId: "", late: "", number: "" });
  return (
    <Page
      title="تذاكر الدعم"
      description={overall ? summaryOf(overall, !!branchId) : undefined}
      download={ready ? { name: "tickets", filters: shown } : undefined}
      actions={
        <>
          {reviewsAssistant && (
            <ButtonLink href="/tickets/assistant" variant="secondary">
              مراجعة المساعد
            </ButtonLink>
          )}
          {(can(me, "tickets.work") || can(me, "cases.work")) && <OpenTicketButton />}
        </>
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <div className="flex w-full flex-wrap gap-1.5">
          {TICKET_VIEW_CODES.map((code) => (
            <Toggle
              key={code}
              pressed={code === view}
              onChange={() =>
                setFilters({ view: code, late: code === "open" || code === "mine" ? late : "" })
              }
            >
              {TICKET_VIEWS[code]}
              {code !== "closed" && overall && (
                <b className="ms-2 tabular-nums">{formatNumber(overall.views[code])}</b>
              )}
            </Toggle>
          ))}
        </div>
        {active && (
          <Toggle
            pressed={late === "true"}
            onChange={(on) => setFilters({ late: on ? "true" : "" })}
          >
            المتأخرة فقط
          </Toggle>
        )}
        <FilterSelect
          label="الموضوع"
          value={topic}
          onChange={(event) => setFilters({ topic: event.target.value })}
        >
          <option value="">كل المواضيع</option>
          {Object.entries(TICKET_TOPICS).map(([code, { label }]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </FilterSelect>
        {me.scope !== "branch" ? (
          <BranchFilter value={branchId} onChange={(id) => setFilters({ branchId: id })} />
        ) : (
          !issue &&
          branchId && (
            <Button variant="secondary" onClick={() => setFilters({ branchId: "" })}>
              إزالة تصفية الفرع <bdi dir="ltr">{branchId}</bdi>
            </Button>
          )
        )}
        {number && !issue && (
          <Button variant="secondary" onClick={() => setFilters({ number: "" })}>
            شحنة <bdi dir="ltr">{number}</bdi> ×
          </Button>
        )}
        {!issue && (topic || (branchId && me.scope !== "branch") || late) && (
          <Button
            variant="secondary"
            onClick={() => setFilters({ topic: "", branchId: "", late: "", number: "" })}
          >
            إزالة الفلاتر
          </Button>
        )}
      </div>
      {issue ? (
        <Notice tone="warn">
          <p role="alert">{issue}</p>
          <Button variant="secondary" onClick={reset}>
            العودة إلى تذاكر الدعم
          </Button>
        </Notice>
      ) : (
        <Panel>
          {paged && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-sand">
              <span className="text-sm text-muted">
                توقّف التحديث التلقائي أثناء تصفّح عدة صفحات.
              </span>
              <Button variant="secondary" disabled={query.isFetching} onClick={refresh}>
                تحديث من البداية
              </Button>
            </div>
          )}
          {ready && tickets.length > 0 && (
            <div className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
              <b>
                {TICKET_VIEWS[view]}
                {late === "true" ? " · المتأخرة فقط" : ""} · {formatNumber(tickets.length)} معروضة
              </b>
              <span className="text-muted">
                {refreshing ? "نحدّث التذاكر…" : active ? "الأقرب موعداً أولاً" : "الأحدث أولاً"}
              </span>
            </div>
          )}
          {tickets.length > 0 && <TicketTable tickets={tickets} refreshing={refreshing} />}
          <ListState
            query={query}
            empty={tickets.length === 0}
            emptyText={late === "true" ? "لا توجد تذاكر متأخرة بهذا الاختيار." : EMPTY[view]}
          />
          {ready && !refreshing && <LoadMore query={query} />}
        </Panel>
      )}
    </Page>
  );
}

/** ما لا تقوله أزرار القائمة تحته */
function summaryOf({ late, rated }: TicketCounts, branch: boolean): string {
  const all = rated.good + rated.bad;
  const details = [
    late > 0 && `${formatNumber(late)} تجاوزت مهلتها`,
    all > 0 && `${formatNumber(rated.good)} من ${formatNumber(all)} تقييمها جيد خلال آخر 30 يوماً`,
  ]
    .filter(Boolean)
    .join("، ");
  return [branch ? "إجمالي الفرع" : "إجمالي نطاقك", details].filter(Boolean).join(" · ");
}

function TicketTable({ tickets, refreshing }: { tickets: Ticket[]; refreshing: boolean }) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const timed = tickets.some((ticket) => ticket.dueAt !== null);
  useEffect(() => {
    if (!timed) return;
    const timer = window.setInterval(tick, 30_000);
    return () => window.clearInterval(timer);
  }, [timed]);
  return (
    <Table head={["التذكرة", "صاحب الطلب", "المسؤول", "الموعد والحالة", ""]}>
      {tickets.map((ticket) => {
        const { id, topic, askerName, branchName, ownerName, closedAt, dueAt } = ticket;
        const { label } = TICKET_TOPICS[topic];
        const priority = priorityOf(ticket);
        return (
          <tr key={id}>
            <td>
              <span className="flex flex-wrap items-center gap-2">
                <Dot tone={toneOf(ticket)} />
                <bdi dir="ltr" className="text-sm text-muted">
                  #{id}
                </bdi>
                {priority && !closedAt && (
                  <Badge tone={ticket.priority === "high" ? "warn" : "bad"}>{priority}</Badge>
                )}
              </span>
              <b className="block mt-1">{label}</b>
            </td>
            <td>
              {askerName}
              <span className="block text-sm text-muted">{branchName ?? "الإدارة العامة"}</span>
            </td>
            <td>
              {ticket.isMine && !closedAt ? (
                <Badge tone="brand">عندي</Badge>
              ) : (
                (ownerName ?? (closedAt ? "—" : "بلا موظف"))
              )}
            </td>
            <td>
              <span className={clsx("font-semibold", isLate(ticket) && "text-bad")}>
                {stateOf(ticket)}
              </span>
              {dueAt && !closedAt && (
                <time dateTime={dueAt} className="block text-sm text-muted">
                  {formatMoment(dueAt)}
                </time>
              )}
            </td>
            <td className="text-end">
              {refreshing ? (
                <span className="text-muted">تحديث…</span>
              ) : (
                <Link
                  prefetch={false}
                  href={`/tickets/${id}`}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center font-semibold text-link"
                  aria-label={`${label}، ${askerName}، تذكرة ${id}`}
                >
                  فتح
                </Link>
              )}
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
