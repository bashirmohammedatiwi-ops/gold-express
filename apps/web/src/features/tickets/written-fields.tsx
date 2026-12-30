"use client";

import { TICKET_EVENTS, type TicketDetail, type TicketStep } from "@dahab/shared";
import { LockKeyhole, MessageSquareText, Phone, UsersRound } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button, Notice, TextArea } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { markWritten } from "@/lib/unsaved";

function destination(ticket: TicketDetail, step: TicketStep) {
  if (step === "ask" || step === "reply" || step === "solve") {
    if (ticket.asker === "merchant")
      return { icon: MessageSquareText, text: "يقرأ التاجر النص في تطبيقه كما تكتبه." };
    if (ticket.channel === "customer_page")
      return { icon: MessageSquareText, text: "يقرأ الزبون النص في صفحة تتبّع البلاغ." };
    return {
      icon: Phone,
      text:
        step === "ask"
          ? "سجّل السؤال الذي طرحته على الزبون بالهاتف."
          : "سجّل ما قلته للزبون بالهاتف.",
    };
  }
  if (step === "to_follow_up") return { icon: UsersRound, text: "تصل تعليماتك إلى فريق المتابعة." };
  if (step === "note") return { icon: LockKeyhole, text: "ملاحظة داخلية لفريق العمل فقط." };
  return { icon: LockKeyhole, text: "يُحفظ النص في سجل التذكرة للفريق." };
}

export function WrittenFields({
  ticket,
  label,
  step,
  changed,
  onReview,
  initialText,
  onDraft,
  error,
}: {
  ticket: TicketDetail;
  label: string;
  step: TicketStep;
  changed: boolean;
  onReview: () => void;
  initialText: string;
  onDraft: (text: string) => void;
  error: string | undefined;
}) {
  const { icon: Icon, text } = destination(ticket, step);
  const latest = ticket.events.at(-1);
  const field = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (initialText) markWritten(field.current);
  }, [initialText]);
  return (
    <>
      <div ref={field} className="grid min-w-0 gap-3 wrap-anywhere">
        <div className="flex items-start gap-2 rounded-control bg-sand px-3 py-2 text-sm">
          <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-bold">{ticket.askerName}</p>
            <p>{text}</p>
          </div>
        </div>
        <TextArea
          label={label}
          name="note"
          defaultValue={initialText}
          onChange={(event) => onDraft(event.currentTarget.value)}
          required
          minLength={3}
          maxLength={1000}
          rows={4}
          error={error}
        />
      </div>
      {changed && (
        <Notice tone="warn">
          <div className="grid min-w-0 gap-2 wrap-anywhere">
            <div role="alert">
              <b>وصل تحديث للتذكرة أثناء الكتابة</b>
              <p className="text-sm">راجع آخر تحديث قبل الحفظ. بقي نصك في الحقل.</p>
            </div>
            {latest && (
              <div className="grid gap-1 rounded-control bg-panel px-3 py-2 text-sm text-ink">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <b>{TICKET_EVENTS[latest.kind]}</b>
                  <time className="text-muted" dateTime={latest.at}>
                    {formatMoment(latest.at)}
                  </time>
                </div>
                <p className="text-muted">{latest.actorName ?? "النظام"}</p>
                {latest.note && <p className="whitespace-pre-line">{latest.note}</p>}
              </div>
            )}
            <Button
              type="button"
              variant="secondary"
              className="sm:justify-self-start"
              onClick={() => {
                onReview();
                field.current?.querySelector("textarea")?.focus();
              }}
            >
              راجعت التحديث
            </Button>
          </div>
        </Notice>
      )}
    </>
  );
}
