"use client";

import { TICKET_ASKERS, type TicketDetail, type TicketStep } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { Clock, Phone } from "lucide-react";
import { useState } from "react";
import { Beside } from "@/components/beside";
import { NoteDialog } from "@/components/note-dialog";
import { PhotoStrip } from "@/components/photo-strip";
import { Button, ButtonLink, FormError, TextArea, WorkPanel } from "@/components/ui";
import { ReadingNote } from "@/features/assistant/reading-note";
import { api } from "@/lib/api";
import { formatMoment } from "@/lib/format";
import { useModuleIsOn, useSave } from "@/lib/queries";
import { ticketReadingQuery } from "@/lib/work-queries";
import { TicketDialog, type TicketQuestion } from "./ticket-dialogs";
import { TicketEvents, TicketFacts } from "./ticket-facts";
import { endOf, isLate, priorityOf, stateOf, suggestedAnswer } from "./ticket-text";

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
  onDone = () => {},
}: {
  ticket: TicketDetail;
  /** بعد خطوة تخرجها من يد صاحبها */
  onDone?: (said: string) => void;
}) {
  const [asked, setAsked] = useState<TicketQuestion>();
  const { id, steps } = ticket;
  const step = useSave((body: { step: TicketStep; note?: string }) =>
    api(`/tickets/${id}/steps`, { method: "POST", body }),
  );
  const isRead = useModuleIsOn("assistant");
  const reading = useQuery({ ...ticketReadingQuery(id), enabled: isRead }).data?.reading;
  const answers = steps.includes("solve");
  const others = ORDER.filter((code) => steps.includes(code));
  const main = answers ? undefined : others.find((code) => MAIN.includes(code));
  const button = (code: TicketQuestion, isMain: boolean) => (
    <Button
      key={code}
      size={isMain ? "main" : "normal"}
      variant={isMain ? "gold" : "secondary"}
      onClick={() => setAsked(code)}
    >
      {LABELS[code]}
    </Button>
  );
  const takes = steps.includes("take") && (
    <Button
      variant={answers || main ? "secondary" : "gold"}
      size="main"
      busy={step.isPending}
      onClick={() => step.mutate({ step: "take" })}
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
          <TicketEvents events={ticket.events} />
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
          {!ticket.closedAt && steps.length > 0 && <AskerPhone id={id} masked={ticket.phone} />}
          {answers && (
            <Answer
              ticket={ticket}
              suggested={reading?.mayJudge ? reading.reply : null}
              onDone={() => onDone("أُجيب عنها")}
            />
          )}
          <FormError error={step.error} />
          {folded}
          {asked && (
            <TicketDialog
              ticket={ticket}
              step={asked}
              onDone={() => {
                setAsked(undefined);
                if (asked === "to_case" || asked === "to_follow_up") onDone(LABELS[asked]);
              }}
              onClose={() => setAsked(undefined)}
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

/** الرقم مخفي حتى يُطلب، وكشفه يُسجل */
function AskerPhone({ id, masked }: { id: number; masked: string }) {
  const reveal = useSave(() => api<{ phone: string }>(`/tickets/${id}/phone`, { method: "POST" }));
  const phone = reveal.data?.phone;
  return (
    <div className="grid gap-2">
      {phone ? (
        <ButtonLink href={`tel:${phone}`} size="main" variant="secondary">
          <Phone aria-hidden className="size-5" />
          اتصل
          <bdi dir="ltr" className="tabular-nums">
            {phone}
          </bdi>
        </ButtonLink>
      ) : (
        <Button
          size="main"
          variant="secondary"
          busy={reveal.isPending}
          onClick={() => reveal.mutate(undefined)}
        >
          <Phone aria-hidden className="size-5" />
          أظهر رقمه
          <bdi dir="ltr" className="tabular-nums">
            {masked}
          </bdi>
        </Button>
      )}
      <FormError error={reveal.error} />
    </div>
  );
}

/** اقتراح المساعد أو حال الشحنة يملأ الحقل، والموظف يغيره كما يريد */
function Answer({
  ticket,
  suggested,
  onDone,
}: {
  ticket: TicketDetail;
  suggested: string | null;
  onDone: () => void;
}) {
  const [typed, setTyped] = useState<string>();
  const [rejects, setRejects] = useState(false);
  const note = typed ?? suggested ?? suggestedAnswer(ticket);
  const save = useSave(() =>
    suggested
      ? api(`/tickets/${ticket.id}/reading`, {
          method: "POST",
          body: { verdict: "send", text: note },
        })
      : api(`/tickets/${ticket.id}/steps`, { method: "POST", body: { step: "solve", note } }),
  );
  return (
    <>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onDone });
        }}
      >
        <TextArea
          label={ticket.asker === "merchant" ? "جوابك له، ويقرؤه في تطبيقه" : "الجواب الذي قلته له"}
          name="note"
          required
          value={note}
          onChange={(event) => setTyped(event.target.value)}
          {...(suggested && { hint: "اقترحه المساعد. اقرأه قبل إرساله." })}
        />
        <Button type="submit" variant="gold" size="main" busy={save.isPending}>
          أجبته
        </Button>
        {suggested && (
          <Button variant="quiet" onClick={() => setRejects(true)}>
            اقتراح المساعد لا يناسب
          </Button>
        )}
        <FormError error={save.error} />
      </form>
      {/* خارج النموذج، وإلا أرسل حفظها الجواب أيضاً */}
      {rejects && (
        <NoteDialog
          path={`/tickets/${ticket.id}/reading`}
          body={{ verdict: "reject" }}
          title="اقتراح لا يناسب"
          description="يُمسح من الحقل، ويُحسب في نتيجة المساعد."
          label="ما الخطأ فيه؟"
          action="امسحه"
          onClose={() => setRejects(false)}
        />
      )}
    </>
  );
}
