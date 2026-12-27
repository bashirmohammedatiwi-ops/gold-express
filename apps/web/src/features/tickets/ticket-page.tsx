"use client";

import { TICKET_TOPICS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { ticketQuery } from "@/lib/work-queries";
import { CustomerRequests } from "./customer-requests";
import { TicketChanges } from "./ticket-changes";
import { TicketPanel } from "./ticket-panel";

const BACK = { href: "/tickets", label: "رجوع إلى التذاكر" };

export function TicketPage({ id }: { id: number }) {
  const query = useQuery(ticketQuery(id));
  const { data: ticket } = query;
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
      narrow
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
