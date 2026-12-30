"use client";

import {
  TICKET_PRIORITIES,
  type TicketAsker,
  type TicketOpened,
  type TicketTopic,
  topicOf,
} from "@dahab/shared";
import { Clock, Headphones, Package } from "lucide-react";
import { Badge, Button, CopyButton, Dialog } from "@/components/ui";
import { formatMoment } from "@/lib/format";

export function CallContext({
  asker,
  topic,
  known,
}: {
  asker: TicketAsker;
  topic: TicketTopic | undefined;
  known: boolean;
}) {
  const rule = topic && topicOf(topic);
  const needsNumber = !known && rule?.needsShipment;
  const Icon = known || needsNumber ? Package : Headphones;
  const hint = needsNumber
    ? "اطلب من المتصل رقم الشحنة. هذا الموضوع يتطلّب ربط الطلب بها."
    : known
      ? asker === "merchant"
        ? "يعتمد الطلب على بيانات تاجر الشحنة. تأكّد من رقم الرجوع إليه."
        : "يعتمد الطلب على بيانات مستلم الشحنة. تأكّد من رقم الرجوع إليه."
      : asker === "merchant"
        ? "دون شحنة، اختر حساب التاجر لربط الطلب به."
        : "دون شحنة، نحتاج اسم الزبون ورقم هاتفه للرد عليه.";
  return (
    <div
      aria-live="polite"
      className="flex items-start gap-2 rounded-control bg-sand px-3 py-2 text-sm wrap-anywhere"
    >
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-link" />
      <div>
        <p>{hint}</p>
        {rule?.caseOnly && (
          <p className="mt-1 font-semibold">يحتاج هذا الطلب إلى فتح قضية قبل حسمه.</p>
        )}
      </div>
    </div>
  );
}

/** ينقل الموظف الرقم وموعد أول رد كما أعادهما الخادم، من دون وعد بموعد الحل. */
export function CallSummary({ ticket, onClose }: { ticket: TicketOpened; onClose: () => void }) {
  const { id, priority, respondBy } = ticket;
  const urgent = priority === "emergency" || priority === "urgent";
  const past = Date.parse(respondBy) <= Date.now();
  return (
    <Dialog title={`سُجلت برقم ${id}`} onClose={onClose}>
      <div className="grid min-w-0 gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone={urgent ? "bad" : priority === "high" ? "warn" : "neutral"}>
            أولويتها: {TICKET_PRIORITIES[priority].label}
          </Badge>
          <CopyButton
            text={String(id)}
            labels={{ idle: "نسخ رقم الطلب", copied: "نُسخ الرقم", failed: "انسخ الرقم يدوياً" }}
          />
        </div>
        {ticket.reviewStatus ? (
          <p>سُجّل الطلب من قبل وتقدّمت معالجته. راجع سجل الطلب قبل إبلاغ المتصل بحالته.</p>
        ) : (
          <>
            <div className="grid gap-1 rounded-control bg-sand p-4">
              <p className="flex items-center gap-2 text-sm font-semibold text-muted">
                <Clock aria-hidden className="size-4" />
                موعد أول رد
              </p>
              <time dateTime={respondBy} className="text-xl font-bold tabular-nums">
                {formatMoment(respondBy)}
              </time>
            </div>
            <p className="text-lg leading-relaxed wrap-anywhere">
              {past ? (
                "انقضى موعد الرد المحدد. راجع سجل الطلب قبل إبلاغ المتصل بالموعد."
              ) : (
                <>
                  قل للمتصل «رقم طلبك{" "}
                  <bdi dir="ltr" className="font-bold tabular-nums">
                    {id}
                  </bdi>
                  ، ونرد عليك قبل {formatMoment(respondBy)}».
                </>
              )}
            </p>
          </>
        )}
        <Button variant="gold" size="main" onClick={onClose}>
          تم
        </Button>
      </div>
    </Dialog>
  );
}
