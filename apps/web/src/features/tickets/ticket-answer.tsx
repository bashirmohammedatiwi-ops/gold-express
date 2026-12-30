"use client";
import type { TicketDetail } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef } from "react";
import {
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Notice,
  TextArea,
} from "@/components/ui";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { forgetSaved, markWritten } from "@/lib/unsaved";
import { AnswerUpdate } from "./answer-update";
import { suggestedAnswer } from "./ticket-text";

export interface AnswerDraft {
  text?: string;
  rejection?: string;
  eventId: number | undefined;
  mine: boolean;
  suggestion: string | null;
}
export interface DraftControls {
  answer: AnswerDraft | undefined;
  onDraft: (draft: AnswerDraft | undefined) => void;
  onDiscard?: () => void;
  leaving?: boolean;
}

export function Answer({
  answer,
  onDraft,
  onDiscard,
  leaving,
  ticket,
  suggested,
  uncertain,
  onDone,
}: DraftControls & {
  ticket: TicketDetail;
  suggested: string | null;
  uncertain: boolean;
  onDone: () => void;
}) {
  const me = useMe();
  const client = useQueryClient();
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const latest = ticket.events.at(-1)?.id;
  const version = { eventId: latest, mine: ticket.isMine, suggestion: suggested };
  const draft = answer ?? version;
  const rejecting = answer?.rejection !== undefined;
  const note = answer?.text ?? draft.suggestion ?? suggestedAnswer(ticket);
  const changed = latest !== draft.eventId;
  const sourceChanged = !uncertain && draft.suggestion !== suggested;
  const refreshReading = () =>
    client.invalidateQueries({ queryKey: ["ticket", ticket.id, "reading"] });
  const save = useMutation({
    retry: false,
    mutationFn: (snapshot: AnswerDraft) => {
      const guard = {
        expectedUserId: me.id,
        expectedIsMine: snapshot.mine,
        expectedEventId: snapshot.eventId,
      };
      const path = `/tickets/${ticket.id}`;
      if (snapshot.rejection !== undefined)
        return api(`${path}/reading`, {
          method: "POST",
          body: { verdict: "reject", note: snapshot.rejection, ...guard },
        });
      return snapshot.suggestion !== null
        ? api(`${path}/reading`, {
            method: "POST",
            body: { verdict: "send", text: snapshot.text, ...guard },
          })
        : api(`${path}/steps`, {
            method: "POST",
            body: { step: "solve", note: snapshot.text, ...guard },
          });
    },
    onSuccess: async (_, snapshot) => {
      if (mounted.current) forgetSaved();
      const reviews = client.invalidateQueries({ queryKey: ["assistant-reviews"] });
      if (snapshot.rejection !== undefined) {
        await Promise.all([refreshReading(), reviews]);
        if (mounted.current)
          onDraft(
            snapshot.text === undefined
              ? undefined
              : { ...snapshot, rejection: undefined, suggestion: null },
          );
        return;
      }
      if (mounted.current) onDone();
      await Promise.all([
        reviews,
        client.invalidateQueries({ queryKey: ["tickets"] }),
        client.invalidateQueries({
          queryKey: ["ticket", ticket.id],
          refetchType: onDiscard ? "none" : "active",
        }),
        client.invalidateQueries({ queryKey: ["overview"] }),
      ]);
    },
    onError: async (error) => {
      if (error instanceof RequestError && [403, 404, 409].includes(error.status)) {
        await client.invalidateQueries({ queryKey: ["ticket", ticket.id] });
      }
    },
  });
  const locked =
    !!leaving || save.isPending || (save.isSuccess && save.variables.rejection === undefined);
  const blocked = locked || changed || sourceChanged || uncertain;
  const review = () => {
    save.reset();
    onDraft({ ...answer, ...draft, eventId: latest });
  };
  const warning = uncertain ? (
    <Notice tone="warn">تعذّر تأكيد حالة اقتراح المساعد. انتظر تحديث التذكرة قبل الإرسال.</Notice>
  ) : sourceChanged ? (
    <Notice tone="warn">
      <p>تغيّر اقتراح المساعد أثناء الكتابة.</p>
      <p>{suggested ?? "لم يعد الاقتراح متاحاً."}</p>
      <Button
        type="button"
        disabled={locked}
        onClick={() => {
          save.reset();
          if (rejecting && !suggested)
            onDraft(
              answer?.text === undefined
                ? undefined
                : { ...answer, suggestion: null, rejection: undefined },
            );
          else onDraft({ ...answer, ...draft, suggestion: suggested });
        }}
      >
        راجعت الاقتراح
      </Button>
    </Notice>
  ) : changed ? (
    <AnswerUpdate ticket={ticket} disabled={locked} onReview={review} />
  ) : null;
  const close = () => {
    if (!locked) {
      save.reset();
      onDraft(
        answer?.text === undefined
          ? undefined
          : { ...draft, text: answer.text, rejection: undefined },
      );
    }
  };
  return (
    <>
      <form
        ref={(form) => {
          if (form && answer?.text !== undefined && !locked) markWritten(form);
        }}
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (blocked || rejecting) return;
          const snapshot = { ...draft, text: note };
          onDraft(snapshot);
          save.mutate(snapshot);
        }}
      >
        <TextArea
          label={ticket.asker === "merchant" ? "جوابك له، ويقرؤه في تطبيقه" : "الجواب الذي قلته له"}
          name="note"
          required
          minLength={3}
          maxLength={1000}
          value={note}
          readOnly={locked}
          onChange={(event) => onDraft({ ...draft, text: event.target.value })}
          {...(draft.suggestion &&
            answer?.text === undefined && { hint: "اقترحه المساعد. اقرأه قبل إرساله." })}
        />
        {!rejecting && warning}
        {answer?.text !== undefined && onDiscard && !locked && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-control bg-sand p-3">
            <p className="text-sm text-muted">مسودة على هذا الجهاز فقط، تُحذف عند مغادرة الصفحة.</p>
            <Button
              variant="quiet"
              onClick={() => {
                if (window.confirm("ترك المسودة والعودة إلى دورك؟ سيُحذف ما كتبت.")) onDiscard();
              }}
            >
              ترك المسودة
            </Button>
          </div>
        )}
        <Button
          type="submit"
          variant="gold"
          size="main"
          disabled={blocked}
          busy={save.isPending && !rejecting}
        >
          أجبته
        </Button>
        {suggested && (
          <Button
            type="button"
            variant="quiet"
            disabled={blocked}
            onClick={() => {
              save.reset();
              onDraft({ ...draft, rejection: "" });
            }}
          >
            اقتراح المساعد لا يناسب
          </Button>
        )}
        {!rejecting && <FormError error={save.error} />}
      </form>
      {rejecting && (
        <Dialog
          title="اقتراح لا يناسب"
          description="يُستبعد الاقتراح وتبقى تعديلاتك إن كتبت جواباً."
          dismissable={!locked}
          onClose={close}
        >
          <form
            className="grid gap-4"
            ref={(form) => {
              if (form && answer.rejection && !locked) markWritten(form);
            }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!blocked && suggested) save.mutate(answer);
            }}
          >
            <TextArea
              label="ما الخطأ فيه؟"
              name="note"
              value={answer.rejection}
              onChange={(e) => onDraft({ ...answer, rejection: e.target.value })}
              required
              maxLength={400}
              readOnly={locked}
              error={fieldErrors(save.error).note}
            />
            {warning}
            <FormActions
              save={save}
              disabled={blocked || !suggested}
              label="امسحه"
              {...(!locked && { onCancel: close })}
            />
          </form>
        </Dialog>
      )}
    </>
  );
}
