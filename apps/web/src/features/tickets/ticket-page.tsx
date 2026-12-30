"use client";

import { can, TICKET_TOPICS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { ticketQuery } from "@/lib/work-queries";
import { CustomerRequests } from "./customer-requests";
import { TicketChanges } from "./ticket-changes";
import { TicketPanel } from "./ticket-panel";

const BACK = { href: "/tickets", label: "رجوع إلى تذاكر الدعم" };

export function TicketPage({ id }: { id: number }) {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && (can(me, "tickets.work") || can(me, "audit.read"));
  const base = ticketQuery(id);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  if (!enabled)
    return (
      <Page narrow title="تذاكر الدعم">
        <Panel>
          <p className="p-5">تعذر التحقق من صلاحية عرض التذاكر.</p>
        </Panel>
      </Page>
    );
  const ticket = query.isSuccess ? query.data : undefined;
  if (!ticket) {
    return (
      <Page narrow title={`التذكرة ${id}`} back={BACK}>
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      </Page>
    );
  }
  return (
    <Page
      key={JSON.stringify([scope, id])}
      title={TICKET_TOPICS[ticket.topic].label}
      description={`التذكرة ${ticket.id}، ${ticket.branchName ?? "الإدارة العامة"}`}
      back={BACK}
      download={{ name: "ticket", filters: { id } }}
    >
      <TicketPanel ticket={ticket} />
      <TicketChanges ticket={ticket} />
      {ticket.asker === "customer" && <CustomerRequests ticketId={ticket.id} />}
    </Page>
  );
}
