"use client";

import { can, onlyReads, TICKET_ASKERS, type TicketDetail, type TicketStep } from "@dahab/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Clock } from "lucide-react";

import { Beside } from "@/components/beside";
import { PhotoStrip } from "@/components/photo-strip";
import { Button, FormError, WorkPanel } from "@/components/ui";
import { ReadingNote } from "@/features/assistant/reading-note";
import { api, RequestError } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { useMe, useModuleIsOn } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { ticketReadingQuery } from "@/lib/work-queries";
import { Answer, type DraftControls } from "./ticket-answer";
import { TicketDialog, type TicketQuestion } from "./ticket-dialogs";
import { TicketEvents, TicketFacts } from "./ticket-facts";
import { TicketPhone } from "./ticket-phone";
import { endOf, isLate, priorityOf, stateOf } from "./ticket-text";
import type { Writing } from "./written-ticket";

/** ما يُكتب أو يُختار في نافذة. الجواب وحده يُكتب في البطاقة نفسها */
const LABELS: Record<TicketQuestion, string> = {
  to_case: "افتح قضية",
  answer: "وصل رده",
  confirm: "أغلقها بعد تأكيده",
  review: "نظرت في التقييم",
  ask: "اسأله عن معلومة",
  reply: "رد مؤقت",
  to_follow_up: "حوّلها للمتابعة",
  retopic: "الموضوع غير صحيح",
  raise: "ارفع الأولوية",
  assign: "أعطها لغيرك",
  note: "ملاحظة داخلية",
  reopen: "افتحها من جديد",
};
/** الأقرب إلى الحل أولاً */
const ORDER = Object.keys(LABELS) as TicketQuestion[];
/** خطوة تنهي ما في اليد، فتستحق الزر الذهبي */
const MAIN: readonly TicketStep[] = ["to_case", "answer", "confirm", "review"];

/** تذكرة واحدة: من ومتى وماذا قال، ثم الجواب أو القضية. والتفاصيل عند الطلب */
export function TicketPanel({
  ticket,
  writing,
  onDone = () => {},
  ...draft
}: DraftControls & {
  ticket: TicketDetail;
  writing: Writing;
  /** بعد خطوة تخرجها من يد صاحبها */
  onDone?: (said: string) => void;
}) {
  const asked = writing.draft?.step;
  const close = () => writing.set(undefined);
  const { id } = ticket;
  const scope = useTicketScope();
  const me = useMe();
  const mayWork = !!scope && can(me, "tickets.work") && !onlyReads(me);
  const steps = mayWork ? ticket.steps : [];
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["ticket", id] }),
      client.invalidateQueries({ queryKey: ["tickets"] }),
    ]);
  const step = useMutation({
    retry: false,
    mutationFn: () =>
      api(`/tickets/${id}/steps`, {
        method: "POST",
        body: {
          step: "take",
          expectedUserId: me.id,
          expectedIsMine: ticket.isMine,
          expectedEventId: ticket.events.at(-1)?.id,
        },
      }),
    onSuccess: () => refresh(),
    onError: async (error) => {
      if (error instanceof RequestError && [403, 404, 409].includes(error.status)) await refresh();
    },
  });
  const isRead = useModuleIsOn("assistant");
  const base = ticketReadingQuery(id, me.id);
  const enabled = mayWork && isRead;
  const read = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  const reading = enabled && read.isSuccess ? read.data.reading : undefined;
  const answers = steps.includes("solve");
  const others = ORDER.filter((code) => steps.includes(code));
  const main = answers ? undefined : others.find((code) => MAIN.includes(code));
  const button = (code: TicketQuestion, isMain: boolean) => (
    <Button
      key={code}
      size={isMain ? "main" : "normal"}
      variant={isMain ? "gold" : "secondary"}
      onClick={() => writing.set({ step: code, ticket, text: "" })}
    >
      {LABELS[code]}
    </Button>
  );
  const takes = steps.includes("take") && (
    <Button
      variant={answers || main ? "secondary" : "gold"}
      size="main"
      busy={step.isPending}
      onClick={() => step.mutate()}
    >
      أنا أعمل عليها
    </Button>
  );
  const rest = others.filter((code) => code !== main);
  return (
    <Beside
      label="التفاصيل وما قيل"
      details={
        <>
          <TicketFacts ticket={ticket} />
          <TicketEvents ticket={ticket} />
        </>
      }
    >
      {(folded) => (
        <WorkPanel
          actions={
            (main || takes) && (
              <>
                {main && button(main, true)}
                {takes}
              </>
            )
          }
          more={rest.length > 0 && rest.map((code) => button(code, false))}
        >
          <Heading ticket={ticket} />
          <p className="text-lg wrap-anywhere sm:text-xl">«{ticket.text}»</p>
          {reading && <ReadingNote reading={reading} />}
          <PhotoStrip photos={ticket.photos} />
          <LastWord ticket={ticket} />
          <TicketPhone ticket={ticket} />
          {answers && (
            <Answer
              key={String(ticket.isMine)}
              {...draft}
              ticket={ticket}
              suggested={reading?.mayJudge ? reading.reply : null}
              uncertain={enabled && !read.isSuccess}
              onDone={() => onDone("أُجيب عنها")}
            />
          )}
          <FormError error={step.error} />
          {folded}
          {asked && steps.includes(asked) && (
            <TicketDialog
              writing={writing}
              ticket={ticket}
              step={asked}
              onDone={() => {
                close();
                if (
                  asked === "assign" ||
                  asked === "confirm" ||
                  asked === "ask" ||
                  asked === "to_case" ||
                  asked === "to_follow_up"
                )
                  onDone(LABELS[asked]);
              }}
              onClose={close}
            />
          )}
        </WorkPanel>
      )}
    </Beside>
  );
}

function Heading({ ticket }: { ticket: TicketDetail }) {
  const { asker, askerName, isMine, ownerName, closedAt } = ticket;
  const state = [priorityOf(ticket), stateOf(ticket)].filter(Boolean).join("، ");
  const owner = isMine ? "عندك" : ownerName && `عند ${ownerName}`;
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
      <div>
        <p className="text-xl font-bold">{askerName}</p>
        <p className="text-muted">
          {[TICKET_ASKERS[asker], !closedAt && owner].filter(Boolean).join("، ")}
        </p>
      </div>
      <p className={clsx("flex items-center gap-2 font-semibold", isLate(ticket) && "text-bad")}>
        <Clock aria-hidden className="size-4.5" />
        {state}
      </p>
    </div>
  );
}

/** ما حدث بعد طلبه: رده الأخير، أو نتيجة القضية، أو ما كُتب عند التقييم */
function LastWord({ ticket }: { ticket: TicketDetail }) {
  const said = ticket.events.findLast(({ kind }) =>
    ["answer", "case_closed", "confirm", "ask"].includes(kind),
  );
  const end = endOf(ticket);
  if (!said?.note && !end) return null;
  const title =
    said?.kind === "case_closed"
      ? "انتهت القضية"
      : said?.kind === "ask"
        ? "سألناه"
        : said?.kind === "answer"
          ? "رده"
          : (end ?? "");
  return (
    <p className="wrap-anywhere">
      <b>{title}</b>
      {said?.note && `: ${said.note}`}
      {said && <span className="text-sm text-muted">، {formatMoment(said.at)}</span>}
    </p>
  );
}
