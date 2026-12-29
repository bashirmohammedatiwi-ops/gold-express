"use client";

import {
  inOrderWords,
  OWN_COMPENSATION_REASONS,
  OWN_COMPENSATION_STATES,
  OWN_TICKET_LABELS,
  type OwnCompensation,
  type TicketStatus,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { MessageCirclePlus } from "lucide-react";
import { useState } from "react";
import {
  Button,
  Dot,
  type DotTone,
  ListState,
  LoadMore,
  Panel,
  PanelTitle,
  Row,
  Rows,
} from "@/components/ui";
import { formatDate, formatMoment, formatNumber } from "@/lib/format";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { DecisionAsk } from "./decision-ask";
import { ProblemDialog } from "./problem-dialog";
import { ownCompensationsQuery, ownHelpQuery, ownTicketsQuery } from "./queries";

const TICKET_TONES: Record<TicketStatus, DotTone> = {
  open: "brand",
  waiting: "warn",
  in_case: "brand",
  solved: "good",
  closed: "none",
};
const COMPENSATION_TONES: Record<OwnCompensation["state"], DotTone> = {
  counting: "none",
  answer: "warn",
  objected: "none",
  paid: "good",
  refused: "bad",
  found: "warn",
  returned: "good",
};

/** ما سألنا عنه وجوابنا عليه، ورقم فرعه لمن يفضّل الهاتف */
export function HelpPage() {
  const help = useQuery(ownHelpQuery).data;
  const claims = useCan("claims.open");
  const money = useCan("money.use");
  const [isAsking, setAsking] = useState(false);
  return (
    <PortalPage
      title="المساعدة"
      download={{ name: "my-tickets" }}
      actions={
        <Button variant="gold" onClick={() => setAsking(true)}>
          <MessageCirclePlus aria-hidden className="size-5" />
          اكتب لنا
        </Button>
      }
    >
      {help?.decisions.map((one) => (
        <DecisionAsk key={one.id} one={one} isFirst={false} />
      ))}
      <Tickets />
      {(claims || money) && <Compensations />}
      {help && (
        <Panel className="p-5">
          <p>
            فرعك {help.branchName}
            {help.branchPhone && (
              <>
                {"، "}
                <a href={`tel:${help.branchPhone}`} className="font-semibold text-link">
                  <bdi dir="ltr">{help.branchPhone}</bdi>
                </a>
              </>
            )}
            . الدوام من {hourText(help.opensAt)} إلى {hourText(help.closesAt)}.
          </p>
          <p className="text-muted">لمشكلة في طلب معين افتح الطلب واضغط «عندي مشكلة».</p>
        </Panel>
      )}
      {isAsking && (
        <ProblemDialog
          title="اكتب لنا"
          kinds={["other", "person"]}
          onClose={() => setAsking(false)}
        />
      )}
    </PortalPage>
  );
}

const hourText = (hour: number): string =>
  hour === 12 ? "12 ظهراً" : hour < 12 ? `${hour} صباحاً` : `${hour - 12} مساءً`;

function Tickets() {
  const query = useInfiniteQuery(ownTicketsQuery);
  const tickets = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <Panel>
      <PanelTitle>ما سألتنا عنه</PanelTitle>
      {tickets.length > 0 && (
        <Rows>
          {tickets.map(({ id, title, status, recipientName, number, payoutId, openedAt }) => (
            <Row
              key={id}
              href={`/help/${id}`}
              mark={<Dot tone={TICKET_TONES[status]} />}
              title={inOrderWords(title)}
              detail={[
                recipientName ?? number,
                payoutId && `كشف ${payoutId}`,
                formatMoment(openedAt),
              ]
                .filter(Boolean)
                .join("، ")}
              aside={<span className="font-semibold">{OWN_TICKET_LABELS[status]}</span>}
            />
          ))}
        </Rows>
      )}
      <ListState
        query={query}
        empty={tickets.length === 0}
        emptyText="لم تسألنا عن شيء بعد. إذا احتجت شيئاً فاكتب لنا."
      />
      <LoadMore query={query} />
    </Panel>
  );
}

function Compensations() {
  const query = useInfiniteQuery(ownCompensationsQuery);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  // أغلب المتاجر لا تعويض لها، فلا تُعرض بطاقة فارغة
  if (query.data && items.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>التعويضات</PanelTitle>
      <Rows>
        {items.map(({ id, state, reason, amount, recipientName, number, decidedAt }) => (
          <Row
            key={id}
            href={`/help/compensations/${id}`}
            mark={<Dot tone={COMPENSATION_TONES[state]} />}
            title={inOrderWords(OWN_COMPENSATION_STATES[state])}
            detail={[
              recipientName ?? number,
              inOrderWords(OWN_COMPENSATION_REASONS[reason]),
              decidedAt && formatDate(decidedAt),
            ]
              .filter(Boolean)
              .join("، ")}
            aside={amount !== null && <b className="figure text-lg">{formatNumber(amount)}</b>}
          />
        ))}
      </Rows>
      <ListState query={query} empty={false} emptyText="" />
      <LoadMore query={query} />
    </Panel>
  );
}
