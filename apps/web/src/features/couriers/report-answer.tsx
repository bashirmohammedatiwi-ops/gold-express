"use client";
import type { CourierReport } from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, FormActions, fieldErrors, TextArea } from "@/components/ui";
import { api, RequestError } from "@/lib/api";
import { formObject } from "@/lib/form";
import { useMe } from "@/lib/queries";
import { forgetSaved } from "@/lib/unsaved";

export function ReportAnswer({
  report,
  onClose,
  draft,
  onDraft,
}: {
  draft: string;
  onDraft: (text: string) => void;
  report: CourierReport;
  onClose: () => void;
}) {
  const me = useMe();
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["courier-reports"] }),
      client.invalidateQueries({ queryKey: ["branch-alerts", report.branchId] }),
      ...(report.caseId === null
        ? []
        : [
            client.invalidateQueries({ queryKey: ["case", report.caseId] }),
            client.invalidateQueries({ queryKey: ["cases"] }),
          ]),
    ]);
  const save = useMutation({
    retry: false,
    mutationFn: (answer: string | undefined) =>
      api(`/courier-reports/${report.id}/answer`, {
        method: "POST",
        body: { answer, expectedUserId: me.id },
      }),
    onSuccess: () => {
      forgetSaved();
      return refresh();
    },
    onError: async (error) => {
      if (error instanceof RequestError && [403, 404, 409].includes(error.status)) await refresh();
    },
  });
  return (
    <Dialog
      title={`الرد على ${report.courierName}`}
      description={
        report.caseId === null
          ? "يقرأ المندوب ردك في هاتفه."
          : "يقرأ المندوب ردك في هاتفه، ويبقى الرد في سجل القضية."
      }
      onClose={onClose}
    >
      <form
        className="grid gap-4"
        onSubmit={(event) => save.mutate(formObject(event).answer, { onSuccess: onClose })}
      >
        <TextArea
          label="ماذا يفعل الآن، ومن يأتيه؟"
          name="answer"
          defaultValue={draft}
          onChange={(event) => onDraft(event.target.value)}
          required
          maxLength={400}
          error={fieldErrors(save.error).answer}
        />
        <FormActions save={save} label="أرسل الرد" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
