"use client";

import type { TicketDetail, TicketStep } from "@dahab/shared";
import { LockKeyhole, MessageSquareText, Phone, UsersRound } from "lucide-react";
import { useEffect, useRef } from "react";
import { TextArea } from "@/components/ui";
import { markWritten } from "@/lib/unsaved";
import { AnswerUpdate } from "./answer-update";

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
  if (step === "assign")
    return { icon: UsersRound, text: "تنتقل التذكرة إلى الموظف المختار دون تغيير موعد الرد." };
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
          required={step !== "confirm"}
          minLength={step === "confirm" ? undefined : 3}
          maxLength={1000}
          rows={4}
          error={error}
        />
      </div>
      {changed && (
        <AnswerUpdate
          ticket={ticket}
          disabled={false}
          onReview={() => {
            onReview();
            field.current?.querySelector("textarea")?.focus();
          }}
        />
      )}
    </>
  );
}
