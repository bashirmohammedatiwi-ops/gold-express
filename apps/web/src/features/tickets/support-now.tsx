"use client";

import { can, TICKET_TOPICS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { ButtonLink, ListState, Panel, StateNote } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { nextTicketQuery } from "@/lib/work-queries";
import { OpenTicketButton } from "./open-ticket-dialog";
import { TicketChanges } from "./ticket-changes";
import { TicketPanel } from "./ticket-panel";

/** تذكرة واحدة أمام الموظف، أقربها موعداً. إذا أنهاها فُتحت التي بعدها */
export function SupportNow() {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && (can(me, "tickets.work") || can(me, "audit.read"));
  const base = nextTicketQuery;
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  const [saved, setSaved] = useState<{ scope: string; id: number; said: string }>();
  if (!enabled)
    return (
      <Page narrow title="تذاكر الدعم">
        <Panel>
          <p className="p-5">تعذر التحقق من صلاحية عرض التذاكر.</p>
        </Panel>
      </Page>
    );
  const data = query.isSuccess ? query.data : undefined;
  const ticket = data?.ticket;
  const left = data ? data.mine - 1 : 0;
  return (
    <Page
      narrow={!ticket}
      title={ticket ? TICKET_TOPICS[ticket.topic].label : "الدعم الآن"}
      description={
        data &&
        [
          `أنجزت ${formatNumber(data.doneToday)} اليوم`,
          left > 0 && `وباقي ${formatNumber(left)} عندك`,
        ]
          .filter(Boolean)
          .join("، ")
      }
      actions={<OpenTicketButton />}
    >
      {!data && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {ticket && (
        <TicketPanel
          key={JSON.stringify([scope, ticket.id])}
          ticket={ticket}
          onDone={(said) => setSaved({ scope, id: ticket.id, said })}
        />
      )}
      {ticket && (
        <TicketChanges key={JSON.stringify(["changes", scope, ticket.id])} ticket={ticket} />
      )}
      {data && !ticket && (
        <Panel>
          <StateNote icon={CircleCheck} title="لا تذكرة تنتظرك الآن.">
            <ButtonLink href="/tickets" variant="secondary">
              تذاكر الدعم
            </ButtonLink>
          </StateNote>
        </Panel>
      )}
      <p role="status" className="text-sm text-muted">
        {saved?.scope === scope &&
          `حُفظ: ${saved.said}. ${ticket && ticket.id !== saved.id && !query.isFetching ? "هذه التذكرة التالية." : ""}`}
      </p>
    </Page>
  );
}
