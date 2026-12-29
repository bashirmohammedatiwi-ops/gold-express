"use client";

import { TICKET_TOPICS } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useState } from "react";
import { Page } from "@/components/page";
import { ButtonLink, ListState, Panel, StateNote } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { nextTicketQuery } from "@/lib/work-queries";
import { OpenTicketButton } from "./open-ticket-dialog";
import { TicketChanges } from "./ticket-changes";
import { TicketPanel } from "./ticket-panel";

/** تذكرة واحدة أمام الموظف، أقربها موعداً. إذا أنهاها فُتحت التي بعدها */
export function SupportNow() {
  const query = useQuery(nextTicketQuery);
  const [saved, setSaved] = useState<string>();
  const { data } = query;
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
      {ticket && <TicketPanel key={ticket.id} ticket={ticket} onDone={setSaved} />}
      {ticket && <TicketChanges ticket={ticket} />}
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
        {saved && `حُفظ: ${saved}. ${ticket ? "هذه التذكرة التالية." : ""}`}
      </p>
    </Page>
  );
}
