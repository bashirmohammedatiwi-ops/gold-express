import {
  TICKET_RATINGS,
  type TicketRating,
  type TrackReport,
  type TrackStepBody,
} from "@dahab/shared";
import { useState } from "react";
import { Button, FormError, fieldErrors, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { TrackFrame } from "./track-frame";
import { type TrackProps, useStep, useTrackAction } from "./use-tracking";

type Ticket = TrackReport;

/** بلاغه: رقمه وموعد ردنا وما نفعله، ثم ما كُتب فيه، وما يقدر يفعله */
export function TicketStep({ token, ticket }: TrackProps & { ticket: Ticket }) {
  const { home } = useStep();
  const isNew = ticket.lines.length === 1 && !ticket.isOver;
  return (
    <TrackFrame
      eyebrow={`${ticket.title}، بلاغ رقم ${formatNumber(ticket.id).replaceAll(",", "")}`}
      title={isNew ? "وصل بلاغك" : ticket.status}
      below={
        (ticket.replyBy || ticket.isLate) && (
          <p className="text-xl font-bold">
            {ticket.replyBy
              ? `نرد عليك قبل ${formatMoment(ticket.replyBy)}`
              : "تأخرنا عن موعدنا، والإدارة تتابع بلاغك"}
          </p>
        )
      }
      footer={
        <Button variant="quiet" size="main" className="w-full" onClick={home}>
          ارجع إلى شحنتك
        </Button>
      }
    >
      {ticket.next && (
        <section className="card p-4.5">
          <h2 className="text-lg">ما سنفعله</h2>
          <p>{ticket.next}</p>
        </section>
      )}
      <Lines ticket={ticket} />
      <Answer token={token} ticket={ticket} />
    </TrackFrame>
  );
}

function Lines({ ticket }: { ticket: Ticket }) {
  const lines = ticket.lines.filter(({ note }) => note !== null);
  if (lines.length === 0) return null;
  return (
    <ul className="card divide-y divide-line px-4.5">
      {lines.map(({ id, at, isOurs, note }) => (
        <li key={id} className="py-3">
          <span className="block text-sm text-muted">
            {isOurs ? "ذهب اكسبرس" : "أنت"}، {formatMoment(at)}
          </span>
          <p className="whitespace-pre-line">{note}</p>
        </li>
      ))}
    </ul>
  );
}

function Answer({ token, ticket: { key, steps } }: { token: string; ticket: Ticket }) {
  const [written, setWritten] = useState(0);
  const send = useTrackAction(
    token,
    (body: TrackStepBody) => api(`/track/${token}/reports/${key}/steps`, { method: "POST", body }),
    // حقل جديد فارغ بعد وصول رسالته
    () => setWritten((count) => count + 1),
  );
  const [note, setNote] = useState("");
  const writes = steps.includes("answer") ? "answer" : steps.includes("reopen") ? "reopen" : null;
  const confirm = (rating: TicketRating) => send.mutate({ step: "confirm", rating });
  return (
    <>
      {steps.includes("confirm") && (
        <section className="card flex flex-col gap-3 p-4.5">
          <h2 className="text-lg">هل انتهت المشكلة؟ كيف كان تعاملنا؟</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {(["good", "bad"] as const).map((rating) => (
              <Button
                key={rating}
                variant="secondary"
                size="main"
                disabled={send.isPending}
                onClick={() => confirm(rating)}
              >
                {TICKET_RATINGS[rating]}
              </Button>
            ))}
          </div>
        </section>
      )}
      {writes && (
        <form
          key={written}
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            send.mutate({ step: writes, note }, { onSuccess: () => setNote("") });
          }}
        >
          <TextArea
            label={writes === "answer" ? "اكتب لنا" : "لم تنتهِ؟ اكتب لنا ما بقي"}
            name="note"
            required
            maxLength={1000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            error={fieldErrors(send.error).note}
          />
          <Button type="submit" variant="secondary" size="main" busy={send.isPending}>
            أرسل
          </Button>
        </form>
      )}
      <FormError error={send.error} />
    </>
  );
}
