"use client";

import { can, TICKET_TOPICS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Page } from "@/components/page";
import { ListState, Panel } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { ticketQuery } from "@/lib/work-queries";
import { CustomerRequests } from "./customer-requests";
import type { AnswerDraft } from "./ticket-answer";
import { TicketChanges } from "./ticket-changes";
import { TicketPanel } from "./ticket-panel";
import { stillAllowed, useWritten } from "./written-ticket";

const BACK = { href: "/tickets", label: "رجوع إلى تذاكر الدعم" };

export function TicketPage({ id }: { id: number }) {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && (can(me, "tickets.work") || can(me, "audit.read"));

  if (!enabled)
    return (
      <Page narrow title="تذاكر الدعم">
        <Panel>
          <p className="p-5">تعذر التحقق من صلاحية عرض التذاكر.</p>
        </Panel>
      </Page>
    );
  return <Detail key={JSON.stringify([scope, id])} id={id} scope={scope} />;
}
function Detail({ id, scope }: { id: number; scope: string }) {
  const writing = useWritten();
  const { draft, set } = writing;
  const [answer, setAnswer] = useState<AnswerDraft>();
  const base = ticketQuery(id, useMe().id);
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope] });
  const ticket = query.isSuccess ? query.data : undefined;
  const temporary =
    query.error instanceof RequestError &&
    (query.error.status >= 500 || query.error.status === 429 || query.error.code === "offline");
  useEffect(() => {
    if (draft && !temporary && !stillAllowed(ticket, draft)) set(undefined);
  }, [draft, temporary, ticket, set]);
  const valid =
    !!ticket &&
    ticket.isMine === answer?.mine &&
    ticket.steps.includes("solve") &&
    !ticket.closedAt;
  useEffect(() => {
    if (!valid && !temporary) setAnswer(undefined);
  }, [valid, temporary]);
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
      <TicketPanel
        writing={writing}
        ticket={ticket}
        answer={valid ? answer : undefined}
        onDraft={setAnswer}
        onDone={() => setAnswer(undefined)}
      />
      <TicketChanges ticket={ticket} />
      {ticket.asker === "customer" && <CustomerRequests ticketId={ticket.id} />}
    </Page>
  );
}
