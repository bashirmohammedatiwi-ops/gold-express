"use client";

import { can, TICKET_TOPICS, type TicketDetail } from "@dahab/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { Page } from "@/components/page";
import { Button, ButtonLink, ListState, Panel, StateNote } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { nextTicketQuery, ticketQuery } from "@/lib/work-queries";
import { OpenTicketButton } from "./open-ticket-dialog";
import { TicketChanges } from "./ticket-changes";
import { TicketPanel } from "./ticket-panel";
import { stillAllowed, useWritten } from "./written-ticket";

/** تذكرة واحدة أمام الموظف، أقربها موعداً. إذا أنهاها فُتحت التي بعدها */
export function SupportNow() {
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
  return <Queue key={scope} scope={scope} />;
}

function Queue({ scope }: { scope: string }) {
  const [draft, setDraft] = useState<TicketDetail>();
  const [draftText, setDraftText] = useState<string>();
  const [generation, setGeneration] = useState(0);
  const [saved, setSaved] = useState<{ id: number; said: string }>();
  const [leaving, setLeaving] = useState(false);
  const writing = useWritten();
  const { draft: message, set: setMessage } = writing;
  const pinned = draft ?? message?.ticket;
  const base = nextTicketQuery;
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled: !pinned });
  const client = useQueryClient();
  const writingId = message?.ticket.id;
  // لا نعيد نسخة الدور السابقة بعد سحب الإسناد أو مغادرة الحوار.
  useEffect(() => {
    if (writingId)
      void client.resetQueries({ queryKey: [...nextTicketQuery.queryKey, scope], exact: true });
  }, [client, scope, writingId]);
  // عند الكتابة نحدّث التذكرة نفسها بدلاً من تبديلها بتذكرة أعجل.
  const detail = ticketQuery(pinned?.id ?? 0);
  const current = useQuery({
    ...detail,
    queryKey: [...detail.queryKey, "editing", scope],
    enabled: !!pinned,
    initialData: pinned,
    retry: false,
    refetchOnMount: false,
    gcTime: 0,
  });
  const data = query.isSuccess ? query.data : undefined;
  const ticket = pinned ? (current.isSuccess ? current.data : undefined) : data?.ticket;
  async function resume() {
    setLeaving(true);
    await query.refetch();
    setGeneration((value) => value + 1);
    setDraftText(undefined);
    setMessage(undefined);
    setDraft(undefined);
    setLeaving(false);
  }
  const temporary =
    current.error instanceof RequestError &&
    (current.error.status === 0 || current.error.status >= 500);
  const lost =
    !!draft &&
    !temporary &&
    (!ticket?.isMine || !!ticket.closedAt || !ticket.steps.includes("solve"));
  useEffect(() => {
    if (lost) setDraftText(undefined);
  }, [lost]);
  const invalid = !!message && !temporary && !stillAllowed(ticket, message);
  useEffect(() => {
    if (invalid || lost) setMessage(undefined);
  }, [invalid, lost, setMessage]);
  if (
    (draft && (temporary || lost || draftText === undefined)) ||
    (message && (temporary || invalid))
  ) {
    return (
      <Page narrow title="الدعم الآن">
        <Panel>
          <div className="grid gap-3 p-5">
            {temporary && (draftText !== undefined || message) ? (
              <>
                <p role="alert">تعذّر تحديث التذكرة. مسودتك باقية في هذه الصفحة حتى يعود الاتصال.</p>
                <Button busy={current.isFetching} onClick={() => void current.refetch()}>
                  إعادة التحقق
                </Button>
                <Button
                  variant="quiet"
                  busy={leaving}
                  onClick={() => {
                    if (window.confirm("ترك المسودة والعودة إلى دورك؟ سيُحذف ما كتبت."))
                      void resume();
                  }}
                >
                  ترك المسودة
                </Button>
              </>
            ) : (
              <>
                <p role="alert">تعذّر تأكيد أن التذكرة ما زالت عندك. أُوقف تحرير الجواب.</p>
                <Button busy={leaving} onClick={resume}>
                  العودة إلى دوري
                </Button>
              </>
            )}
          </div>
        </Panel>
      </Page>
    );
  }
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
      {!data && !pinned && (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
      {ticket && (
        <TicketPanel
          writing={writing}
          key={JSON.stringify([scope, ticket.id, generation, ticket.isMine])}
          ticket={ticket}
          initialText={draftText}
          onDraft={(value) => {
            setDraftText(value);
            if (!draft) {
              setSaved(undefined);
              setDraft(ticket);
            }
          }}
          onDiscard={resume}
          leaving={leaving}
          onDone={(said) => {
            setSaved({ id: ticket.id, said });
            if (draft) void resume();
          }}
        />
      )}
      {ticket && (
        <TicketChanges key={JSON.stringify(["changes", scope, ticket.id])} ticket={ticket} />
      )}
      {data && !pinned && !ticket && (
        <Panel>
          <StateNote icon={CircleCheck} title="لا تذكرة تنتظرك الآن.">
            <ButtonLink href="/tickets" variant="secondary">
              تذاكر الدعم
            </ButtonLink>
          </StateNote>
        </Panel>
      )}
      <p role="status" className="text-sm text-muted">
        {saved &&
          `حُفظ: ${saved.said}. ${ticket && ticket.id !== saved.id && !query.isFetching ? "هذه التذكرة التالية." : ""}`}
      </p>
    </Page>
  );
}
