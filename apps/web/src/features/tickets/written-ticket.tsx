"use client";
import type { TicketDetail } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef, useState } from "react";
import { Dialog, FormActions, fieldErrors } from "@/components/ui";
import { api, RequestError } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { forgetSaved } from "@/lib/unsaved";
import type { Written } from "./ticket-dialogs";
import { WrittenFields } from "./written-fields";

interface Draft {
  ticket: TicketDetail;
  step: Written;
  text: string;
}
export function useWritten() {
  const [draft, set] = useState<Draft>();
  return { draft, set };
}
export type Writing = ReturnType<typeof useWritten>;
export function stillAllowed(ticket: TicketDetail | null | undefined, draft: Draft) {
  return (
    ticket?.id === draft.ticket.id &&
    ticket.isMine === draft.ticket.isMine &&
    ticket.steps.includes(draft.step)
  );
}
export function WrittenDialog({
  ticket,
  writing,
  title,
  description,
  label,
  action,
  onDone,
  onClose,
}: {
  ticket: TicketDetail;
  writing: Writing;
  title: string;
  description: string;
  label: string;
  action: string;
  onDone: () => void;
  onClose: () => void;
}) {
  const me = useMe();
  const client = useQueryClient();
  const { draft, set } = writing;
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const latest = ticket.events.at(-1)?.id;
  const expectedEventId = draft?.ticket.events.at(-1)?.id;
  const changed = latest !== expectedEventId;
  const refresh = () => client.invalidateQueries({ queryKey: ["ticket", ticket.id] });
  const save = useMutation({
    retry: false,
    mutationFn: (note: string | undefined) =>
      api(`/tickets/${ticket.id}/steps`, {
        method: "POST",
        body: {
          step: draft?.step,
          note,
          expectedUserId: me.id,
          expectedIsMine: draft?.ticket.isMine,
          expectedEventId,
        },
      }),
    onSuccess: async () => {
      if (active.current) {
        forgetSaved();
        onDone();
      }
      await Promise.all([
        refresh(),
        client.invalidateQueries({ queryKey: ["tickets"] }),
        ...(draft?.step === "to_follow_up"
          ? [client.invalidateQueries({ queryKey: ["follow-ups"] })]
          : []),
      ]);
    },
    onError: async (error) => {
      if (error instanceof RequestError && [403, 404, 409].includes(error.status)) await refresh();
    },
  });
  if (!draft || !stillAllowed(ticket, draft)) return null;
  const blocked = changed || save.isPending || save.isSuccess;
  return (
    <Dialog title={title} description={description} dismissable={!save.isPending} onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          const { note } = formObject(event);
          if (!blocked) save.mutate(note);
        }}
      >
        <fieldset className="grid min-w-0 gap-4" disabled={save.isPending}>
          <WrittenFields
            ticket={ticket}
            label={label}
            step={draft.step}
            changed={changed}
            onReview={() => {
              set({ ...draft, ticket });
              save.reset();
            }}
            error={fieldErrors(save.error).note}
            initialText={draft.text}
            onDraft={(text) => set({ ...draft, text })}
          />
        </fieldset>
        <FormActions
          save={save}
          disabled={blocked}
          label={action}
          {...(!save.isPending && { onCancel: onClose })}
        />
      </form>
    </Dialog>
  );
}
