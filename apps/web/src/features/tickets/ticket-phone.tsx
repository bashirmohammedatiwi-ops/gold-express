"use client";

import {
  can,
  maskPhone,
  normalizeIraqiMobile,
  onlyReads,
  type TicketDetail,
  type TicketExpectations,
} from "@dahab/shared";
import { EyeOff, Phone } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";

export function TicketPhone({ ticket }: { ticket: TicketDetail }) {
  const me = useMe();
  const scope = useTicketScope();
  if (
    !scope ||
    !can(me, "tickets.work") ||
    onlyReads(me) ||
    ticket.closedAt ||
    !ticket.steps.length
  )
    return null;
  // تتبدّل هوية العرض حتى لو تشابه اسما الموظفين.
  const key = JSON.stringify([
    scope,
    ticket.id,
    ticket.isMine,
    ticket.ownerName,
    ticket.phone,
    ticket.events.at(-1)?.id,
  ]);
  return <Reveal key={key} ticket={ticket} userId={me.id} />;
}

const VISIBLE_MS = 60_000;

function Reveal({ ticket, userId }: { ticket: TicketDetail; userId: string }) {
  const active = useRef<AbortController | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [pending, setPending] = useState(false);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState("");
  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    window.clearTimeout(timer.current);
  }, []);
  const hide = useCallback(() => {
    cancel();
    setPending(false);
    setPhone("");
    setError("");
  }, [cancel]);
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) hide();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", hide);
    return () => {
      cancel();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", hide);
    };
  }, [cancel, hide]);

  async function reveal() {
    if (active.current || phone || document.hidden) return;
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setError("");
    try {
      const answer = await api<{ phone: string }>(`/tickets/${ticket.id}/phone`, {
        method: "POST",
        signal: controller.signal,
        body: {
          expectedUserId: userId,
          expectedIsMine: ticket.isMine,
        } satisfies TicketExpectations,
      });
      if (controller.signal.aborted || document.hidden) return;
      const mobile = normalizeIraqiMobile(answer.phone);
      if (!mobile) throw new Error();
      setPhone(mobile);
      timer.current = window.setTimeout(hide, VISIBLE_MS);
    } catch (cause) {
      if (controller.signal.aborted || document.hidden) return;
      setError(
        cause instanceof RequestError && [401, 403, 404, 409].includes(cause.status)
          ? "تعذّر التحقق من صلاحية الاتصال. حدّث التذكرة أولاً."
          : "تعذّر إظهار الرقم. تحقّق من الاتصال وحاول مجدداً.",
      );
    } finally {
      if (active.current === controller) {
        active.current = null;
        setPending(false);
      }
    }
  }

  return (
    <section
      aria-label="هاتف صاحب التذكرة"
      className="grid min-w-0 gap-2 rounded-control bg-sand p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {phone ? (
          <>
            <ButtonLink href={`tel:${phone}`} variant="secondary" className="grow">
              <Phone aria-hidden className="size-5" />
              اتصل{" "}
              <bdi dir="ltr" className="tabular-nums">
                {phone}
              </bdi>
            </ButtonLink>
            <Button variant="quiet" className="grow" onClick={hide}>
              <EyeOff aria-hidden className="size-4" />
              إخفاء الرقم
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" className="grow px-2!" busy={pending} onClick={reveal}>
              <Phone aria-hidden className="size-4" />
              أظهر رقمه{" "}
              <bdi dir="ltr" className="tabular-nums">
                {maskPhone(ticket.phone)}
              </bdi>
            </Button>
            {pending && (
              <Button variant="quiet" onClick={hide}>
                إلغاء
              </Button>
            )}
          </>
        )}
      </div>
      <p className="text-sm text-muted">
        {phone
          ? "يختفي الرقم بعد دقيقة أو عند مغادرة التبويب."
          : "يُسجَّل كشف الرقم، ويظهر لمدة دقيقة فقط."}
      </p>
      {error && (
        <p role="alert" className="text-bad">
          {error}
        </p>
      )}
    </section>
  );
}
