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
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { BranchFilter } from "@/components/choices";
import { Page } from "@/components/page";
import {
  Badge,
  ButtonLink,
  Dot,
  FilterSelect,
  ListState,
  LoadMore,
  OpenLink,
  Panel,
  Strip,
  Table,
  Toggle,
} from "@/components/ui";
import { useFilters } from "@/lib/filters";
import { formatNumber } from "@/lib/format";
import { useMe, useModuleIsOn } from "@/lib/queries";
import { ticketCountsQuery, ticketsQuery } from "@/lib/work-queries";
import { OpenTicketButton } from "./open-ticket-dialog";
import { isLate, priorityOf, stateOf, toneOf } from "./ticket-text";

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
  const [filters, setFilters] = useFilters("view", "branchId", "topic");
  const { branchId, topic } = filters;
  const { data: counts } = useQuery(ticketCountsQuery(branchId));
  const view = TICKET_VIEW_CODES.find((code) => code === filters.view) ?? "open";
  const shown = { view, branchId, topic };
  const query = useInfiniteQuery({ ...ticketsQuery(shown), placeholderData: keepPreviousData });
  const tickets = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Page
      title="تذاكر الدعم"
      description={counts && summaryOf(counts)}
      download={{ name: "tickets", filters: shown }}
      actions={
        <>
          {reviewsAssistant && (
            <ButtonLink href="/tickets/assistant" variant="secondary">
              مراجعة المساعد
            </ButtonLink>
          )}
          <OpenTicketButton />
        </>
      }
    >
      <div className="flex flex-wrap gap-2.5">
        <Strip>
          {TICKET_VIEW_CODES.map((code) => (
            <Toggle key={code} pressed={code === view} onChange={() => setFilters({ view: code })}>
              {TICKET_VIEWS[code]}
              {code !== "closed" && counts && (
                <b className="ms-2 tabular-nums">{formatNumber(counts.views[code])}</b>
              )}
            </Toggle>
          ))}
        </Strip>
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
        <BranchFilter value={branchId} onChange={(id) => setFilters({ branchId: id })} />
      </div>
      <Panel>
        {tickets.length > 0 && <TicketTable tickets={tickets} />}
        <ListState query={query} empty={tickets.length === 0} emptyText={EMPTY[view]} />
        <LoadMore query={query} />
      </Panel>
    </Page>
  );
}

function summaryOf({ views, late, rated }: TicketCounts): string {
  const all = rated.good + rated.bad;
  return [
    `${formatNumber(views.open)} تنتظرنا`,
    late > 0 && `${formatNumber(late)} تجاوزت مهلتها`,
    all > 0 && `${formatNumber(rated.good)} من ${formatNumber(all)} تقييمها جيد`,
  ]
    .filter(Boolean)
    .join("، ");
}

const TicketTable = ({ tickets }: { tickets: Ticket[] }) => (
  <Table head={["الموضوع", "من", "الفرع", "عند", "الموعد", ""]}>
    {tickets.map((ticket) => {
      const { id, topic, askerName, branchName, ownerName, closedAt } = ticket;
      const { label } = TICKET_TOPICS[topic];
      const priority = priorityOf(ticket);
      return (
        <tr key={id}>
          <td className="font-semibold">
            <span className="flex items-center gap-2.5">
              <Dot tone={toneOf(ticket)} />
              {label}
            </span>
          </td>
          <td>{askerName}</td>
          <td>{branchName ?? "الإدارة العامة"}</td>
          <td>{ownerName ?? (closedAt ? "" : "بلا موظف")}</td>
          <td className={clsx("whitespace-nowrap", isLate(ticket) && "font-semibold text-bad")}>
            {stateOf(ticket)}
            {priority && !closedAt && (
              <span className="ms-2">
                <Badge tone="bad">{priority}</Badge>
              </span>
            )}
          </td>
          <td className="text-end">
            <OpenLink href={`/tickets/${id}`} label={`${label}، ${askerName}`} />
          </td>
        </tr>
      );
    })}
  </Table>
);
