"use client";

import { TICKET_EVENTS, type TicketDetail } from "@dahab/shared";
import { MessageSquareText } from "lucide-react";
import { useId } from "react";
import { Button, Notice } from "@/components/ui";
import { formatMoment } from "@/lib/format";

/** تُراجع آخر حركة من التذكرة نفسها، ولا يرسل زر المراجعة نصّ الموظف. */
export function AnswerUpdate({
  ticket,
  onReview,
  disabled,
}: {
  ticket: TicketDetail;
  onReview: () => void;
  disabled: boolean;
}) {
  const latest = ticket.events.at(-1);
  const hint = useId();
  return (
    <Notice tone="warn">
      <div className="grid min-w-0 gap-2.5 wrap-anywhere">
        <div role="alert" key={latest?.id}>
          <p className="flex items-start gap-2 font-bold">
            <MessageSquareText aria-hidden className="mt-0.5 size-5 shrink-0" />
            وصل تحديث للتذكرة أثناء الكتابة
          </p>
          <p id={hint} className="mt-1 text-sm">
            راجع آخر تحديث قبل الحفظ. بقي نصك في الحقل.
          </p>
        </div>
        {latest && (
          <div className="grid min-w-0 gap-1 rounded-control bg-panel px-3 py-2 text-sm text-ink">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2">
              <b>{TICKET_EVENTS[latest.kind]}</b>
              <time dateTime={latest.at} className="text-muted tabular-nums">
                {formatMoment(latest.at)}
              </time>
            </div>
            <span className="text-muted">{latest.actorName ?? "النظام"}</span>
            {latest.note && (
              <p
                dir="auto"
                className="mt-1 border-t border-line pt-2 text-base whitespace-pre-line"
              >
                {latest.note}
              </p>
            )}
          </div>
        )}
        <Button
          type="button"
          aria-describedby={hint}
          variant="secondary"
          disabled={disabled}
          className="sm:justify-self-start"
          onClick={onReview}
        >
          راجعت التحديث
        </Button>
      </div>
    </Notice>
  );
}
