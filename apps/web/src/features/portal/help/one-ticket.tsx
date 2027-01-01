"use client";

import {
  inOrderWords,
  OWN_TICKET_LABELS,
  OWN_TICKET_LINES,
  type OwnTicket,
  type OwnTicketLineKind,
  type OwnTicketStepBody,
  TICKET_RATING_CODES,
  type TicketRating,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import clsx from "clsx";
import { useRef, useState } from "react";
import { PhotoStrip } from "@/components/photo-strip";
import {
  Button,
  ButtonLink,
  FormError,
  fieldErrors,
  ListState,
  Notice,
  Panel,
  TextArea,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OWN_PHOTOS, PhotoPicker, usePickedPhotos } from "../photos/photo-picker";
import { useCan } from "../queries";
import { PortalPage } from "../shell/page";
import { ownTicketQuery } from "./queries";

/** طلب مساعدة واحد كمحادثة: ما قيل، وأين وصل، ورده تحته */
export function OneTicket({ id }: { id: number }) {
  const query = useQuery(ownTicketQuery(id));
  const ticket = query.data;
  const opensOrder = useCan("shipments.read") && ticket?.number;
  return (
    <PortalPage
      narrow
      title={ticket ? inOrderWords(ticket.title) : "المساعدة"}
      description={
        ticket &&
        [
          ticket.recipientName ?? ticket.number,
          ticket.payoutId && `كشف ${ticket.payoutId}`,
          OWN_TICKET_LABELS[ticket.status],
        ]
          .filter(Boolean)
          .join("، ")
      }
      back={{ href: "/help", label: "إلى المساعدة" }}
      download={{ name: "my-ticket", filters: { id } }}
      actions={opensOrder && <ButtonLink href={`/orders/${ticket.number}`}>افتح الطلب</ButtonLink>}
    >
      {ticket ? (
        <Talk ticket={ticket} />
      ) : (
        <Panel>
          <ListState query={query} empty={false} emptyText="" />
        </Panel>
      )}
    </PortalPage>
  );
}

/** «الطلب» في هذه البوابة ما يرسله إلى زبونه، فلا يُسمى به ما كتبه لنا */
const LINES: Record<OwnTicketLineKind, string> = {
  ...OWN_TICKET_LINES,
  opened: "البداية",
  answer: "رد متجرك",
  to_follow_up: "وصل الأمر إلى المتابعة",
  confirm: "انتهى الأمر",
};

function Talk({ ticket }: { ticket: OwnTicket }) {
  const { lines, photos, steps, replyBy, isLate } = ticket;
  return (
    <>
      <Panel className="p-5">
        <ol className="grid gap-3">
          {lines.map(({ id, at, kind, byName, note }) => (
            <li
              key={id}
              className={clsx(
                "max-w-xl rounded-panel px-4 py-3",
                byName ? "bg-brand-tint" : "ms-auto bg-sand",
              )}
            >
              <p className="text-xs text-muted">
                {byName ?? "ذهب اكسبرس"} · {LINES[kind]} · {formatMoment(at)}
              </p>
              {note && <p className="wrap-anywhere whitespace-pre-line">{note}</p>}
            </li>
          ))}
        </ol>
        {photos.length > 0 && (
          <div className="mt-4">
            <PhotoStrip photos={photos} from={OWN_PHOTOS} />
          </div>
        )}
      </Panel>
      {isLate ? (
        <Notice tone="warn">تأخرنا عليك. وصل الأمر إلى مدير الفرع.</Notice>
      ) : (
        replyBy && <Notice tone="neutral">نرد عليك حتى {formatMoment(replyBy)}.</Notice>
      )}
      {steps.includes("confirm") && <IsSolved ticket={ticket} />}
      {steps.includes("answer") && <Answer ticket={ticket} />}
      {steps.includes("reopen") && !steps.includes("answer") && <Reopen ticket={ticket} />}
    </>
  );
}

/** ما أُعيد بعد أن ضاع جوابه يحمل آخر سطر رآه أول مرة، فلا يُكتب مرتين ولو كتبنا له بينهما */
function useStep({ id, lines }: OwnTicket) {
  const unanswered = useRef<OwnTicketStepBody>(null);
  return useSave(async (step: OwnTicketStepBody) => {
    const before = unanswered.current;
    const isAgain = before?.step === step.step && before.note === step.note;
    const sawLine = isAgain ? before.sawLine : lines.at(-1)?.id;
    unanswered.current = { ...step, sawLine };
    await send(`/tickets/${id}/steps`, unanswered.current);
    unanswered.current = null;
  });
}

/** حُلّت؟ تقييمه يغلقها، وكتابته تحت تعيدها إلينا */
function IsSolved({ ticket }: { ticket: OwnTicket }) {
  const save = useStep(ticket);
  const [rating, setRating] = useState<TicketRating>();
  return (
    <Panel waiting className="grid gap-3 p-5">
      <h2 className="text-lg">هل انتهى الأمر؟</h2>
      <p className="text-muted">إذا بقي شيء فاكتبه تحت. وإذا انتهى فقل لنا كيف كانت خدمتنا.</p>
      <div className="flex flex-wrap gap-2.5">
        {TICKET_RATING_CODES.map((code) => (
          <Button
            key={code}
            variant="secondary"
            busy={save.isPending && rating === code}
            disabled={save.isPending}
            onClick={() => {
              setRating(code);
              save.mutate({ step: "confirm", rating: code, note: null });
            }}
          >
            انتهى، والخدمة {code === "good" ? "جيدة" : "سيئة"}
          </Button>
        ))}
      </div>
      <FormError error={save.error} />
    </Panel>
  );
}

function Answer({ ticket }: { ticket: OwnTicket }) {
  const save = useStep(ticket);
  const picked = usePickedPhotos();
  const [round, setRound] = useState(0);
  return (
    <Panel className="p-5">
      <form
        key={round}
        className="grid gap-4"
        onSubmit={(event) =>
          save.mutate(
            { step: "answer", note: formObject(event).note ?? "", photoIds: picked.ids },
            {
              onSuccess: () => {
                picked.clear();
                setRound(round + 1);
              },
            },
          )
        }
      >
        <TextArea label="ردك" name="note" rows={3} required error={fieldErrors(save.error).note} />
        <PhotoPicker picked={picked} label="صور (اختياري)" />
        <FormError error={save.error} />
        <Button type="submit" busy={save.isPending || picked.isSending} className="sm:w-fit">
          أرسل
        </Button>
      </form>
    </Panel>
  );
}

function Reopen({ ticket }: { ticket: OwnTicket }) {
  const save = useStep(ticket);
  return (
    <Panel className="p-5">
      <form
        className="grid gap-4"
        onSubmit={(event) => save.mutate({ step: "reopen", note: formObject(event).note ?? "" })}
      >
        <TextArea
          label="لم ينتهِ الأمر؟ اكتب ما بقي ونفتحه من جديد"
          name="note"
          rows={3}
          required
          minLength={3}
          error={fieldErrors(save.error).note}
        />
        <FormError error={save.error} />
        <Button type="submit" variant="secondary" busy={save.isPending} className="sm:w-fit">
          افتحه من جديد
        </Button>
      </form>
    </Panel>
  );
}
