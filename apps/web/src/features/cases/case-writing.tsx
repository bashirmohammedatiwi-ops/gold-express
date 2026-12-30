"use client";

import {
  CASE_EVENTS,
  CASE_KIND_LABELS,
  CASE_OUTCOMES,
  CASE_STEPS,
  type CaseDetail,
  CLOSING_OUTCOMES,
  can,
  onlyReads,
  problemOf,
  REOPEN_DAYS,
  WAITING_FOR,
  WAITING_HOURS,
} from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useLayoutEffect, useRef } from "react";
import { ChooseOption, LabelOptions } from "@/components/choices";
import { Button, Dialog, FormActions, fieldErrors, SelectField, TextArea } from "@/components/ui";
import { api, isOffline, RequestError } from "@/lib/api";
import { formObject } from "@/lib/form";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { forgetSaved, markWritten } from "@/lib/unsaved";
import { caseQuery } from "@/lib/work-queries";
import { caseMoneyQueries } from "./case-money-queries";
import { isLate, stateOf } from "./case-state";
import type { CaseWritingState } from "./use-case-detail";

const prompts = {
  close: ["ماذا فعلنا؟", "دوّن ما يثبت النتيجة. قد لا تتاح إعادة الفتح بعد الإغلاق."],
  reopen: ["ما الجديد؟", "أضف الدليل الجديد. تعود القضية للتحقيق وتُحدّد لها مهلة جديدة."],
  note: ["ماذا عرفت أو فعلت؟", "تُضاف الملاحظة إلى السجل دون تغيير المسؤول أو الموعد."],
  wait: [
    "ماذا ننتظر منه؟",
    `تتوقف المهلة حتى يصل الجواب. بعد ${formatNumber(WAITING_HOURS)} ساعة تعود القضية للمتابعة بما توفر من أدلة.`,
  ],
  resume: ["ما الجواب؟", "يُسجّل الجواب وتعود مهلة المتابعة إلى العمل."],
  ask_decision: [
    "ما الذي ثبت، وماذا تقترح؟",
    "ينتقل الملف إلى صاحب القرار وينتهي الانتظار الحالي.",
  ],
} as const;

export function CaseWriting({
  item,
  draft,
  setDraft,
}: {
  item: CaseDetail;
  draft: NonNullable<CaseWritingState["draft"]>;
  setDraft: CaseWritingState["setDraft"];
}) {
  const { text, reviewed, step, waitingFor, outcome } = draft;
  const form = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    if (text || waitingFor || outcome) markWritten(form.current);
  }, [text, waitingFor, outcome]);
  const onClose = () => setDraft(undefined);
  const me = useMe();
  const scope = useTicketScope();
  const client = useQueryClient();
  const latest = item.events.at(-1)?.id ?? null;

  const changed = latest !== reviewed;

  const since = item.events.findIndex((e) => e.id === reviewed);
  const updates = changed ? item.events.slice(since + 1) : [];
  const [question, hint] = prompts[step];
  const problem = problemOf(item.kind);
  const affectsDues = step === "close" && problem.holdsDue;
  const refresh = async () => {
    const detail = client.invalidateQueries({
      queryKey: caseQuery(item.id, scope, me.id).queryKey,
      exact: true,
    });
    if (step === "note") return detail;
    const money =
      step === "close" || step === "reopen"
        ? caseMoneyQueries(item.kind, !!item.number, step)
        : undefined;
    await Promise.all([
      detail,
      ...(step === "close" || step === "reopen"
        ? [client.invalidateQueries({ queryKey: ["branch-alerts"] })]
        : []),
      ...(money ? [client.invalidateQueries({ predicate: money })] : []),
      client.invalidateQueries({ queryKey: ["cases"] }),
      client.invalidateQueries({ queryKey: ["overview"] }),
    ]);
  };
  const save = useMutation({
    retry: false,
    networkMode: "always",
    mutationFn: (fields: Record<string, string>) =>
      api(`/cases/${item.id}/steps`, {
        method: "POST",
        body: {
          step,
          note: fields.note?.trim(),
          ...(step === "close" && { outcome: fields.outcome }),
          ...(step === "wait" && { waitingFor: fields.waitingFor }),
          expectedEventId: reviewed,
          expectedIsMine: item.isMine,
          expectedUserId: me.id,
        },
      }),
    onSuccess: () => {
      void refresh();
    },
    onError: async (error) => {
      if (
        isOffline(error) ||
        (error instanceof RequestError &&
          ([403, 404, 408, 409].includes(error.status) || error.status >= 500))
      )
        await refresh();
    },
  });
  if (
    !scope ||
    onlyReads(me) ||
    !can(me, "cases.work") ||
    !can(me, "shipments.read") ||
    !item.steps.includes(step)
  )
    return null;
  const errors = fieldErrors(save.error);
  const blocked =
    (step === "close" && !outcome) ||
    changed ||
    save.isPending ||
    save.isSuccess ||
    text.trim().length < 3;
  const repeated = updates.some(
    (e) => e.kind === (step === "close" ? "closed" : step) && e.note?.trim() === text.trim(),
  );
  return (
    <Dialog
      title={CASE_STEPS[step]}
      description={`القضية ${item.id}، ${CASE_KIND_LABELS[item.kind]}`}
      dismissable={!save.isPending}
      onClose={onClose}
    >
      <form
        ref={form}
        className="grid min-w-0 gap-4"
        onSubmit={(event) => {
          const fields = formObject(event);
          if (!blocked)
            save.mutate(fields, {
              onSuccess: () => {
                forgetSaved();
                onClose();
              },
            });
        }}
      >
        <fieldset disabled={save.isPending} className="grid min-w-0 gap-3">
          <div className="grid gap-1 rounded-control bg-sand p-3 text-sm wrap-anywhere">
            <div className="flex flex-wrap justify-between gap-2 font-semibold">
              <span>{item.ownerName ?? "بلا مسؤول محدد"}</span>
              <span className={isLate(item) ? "text-bad" : "text-link"}>{stateOf(item)}</span>
            </div>
            <p>{hint}</p>
            {affectsDues && (
              <p className="font-semibold">
                إذا كان مستحق التاجر موقوفاً بهذه القضية، فسيُرفع الحجز عند الإغلاق.
              </p>
            )}
            {step === "reopen" && item.closedAt && (
              <>
                <p>
                  تنتهي مهلة طلب إعادة الفتح في{" "}
                  <b>
                    {formatMoment(
                      new Date(Date.parse(item.closedAt) + REOPEN_DAYS * 86400000).toISOString(),
                    )}
                  </b>
                  .
                </p>
                {problem.holdsDue && (
                  <p>إعادة الفتح لا تعيد حجز المستحق تلقائياً. راجع الحسابات قبل المتابعة.</p>
                )}
              </>
            )}
          </div>
          {step === "close" && (
            <SelectField
              label="كيف انتهت؟"
              name="outcome"
              required
              value={outcome}
              onChange={(e) => setDraft({ ...draft, outcome: e.target.value })}
              error={errors.outcome}
            >
              <ChooseOption />
              {CLOSING_OUTCOMES.map((code) => (
                <option key={code} value={code}>
                  {CASE_OUTCOMES[code]}
                </option>
              ))}
            </SelectField>
          )}
          {step === "reopen" && item.decisionNote && (
            <div className="grid gap-1 rounded-control border border-line p-3 text-sm wrap-anywhere">
              <b>سبب الإغلاق السابق</b>
              <p>{item.decisionNote}</p>
            </div>
          )}
          {step === "wait" && (
            <SelectField
              label="من ننتظر؟"
              name="waitingFor"
              required
              value={waitingFor}
              onChange={(e) => setDraft({ ...draft, waitingFor: e.target.value })}
              error={errors.waitingFor}
            >
              <ChooseOption />
              <LabelOptions labels={WAITING_FOR} />
            </SelectField>
          )}
          <TextArea
            label={question}
            name="note"
            required
            minLength={3}
            maxLength={1000}
            value={text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            error={errors.note}
          />
          {changed && (
            <section
              role="alert"
              className="grid min-w-0 gap-2 rounded-control border border-line p-3 text-sm wrap-anywhere"
            >
              <b>تغيّر سجل القضية أثناء الكتابة</b>
              <div className="grid max-h-48 gap-2 overflow-y-auto">
                {updates.map((e) => (
                  <div key={e.id}>
                    <div className="flex flex-wrap justify-between gap-1">
                      <span className="font-semibold">
                        {CASE_EVENTS[e.kind]} · {e.actorName ?? "النظام"}
                      </span>
                      <time className="text-muted" dateTime={e.at}>
                        {formatMoment(e.at)}
                      </time>
                    </div>
                    <p>{e.note}</p>
                  </div>
                ))}
              </div>
              {repeated && (
                <p className="font-semibold text-bad">
                  النص نفسه موجود في التحديث. إذا سُجّل ما كتبته، ارجع دون إرساله مرة أخرى.
                </p>
              )}
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setDraft({ ...draft, reviewed: latest });
                  save.reset();
                }}
              >
                راجعت التحديث
              </Button>
            </section>
          )}
        </fieldset>
        <FormActions
          save={save}
          disabled={blocked}
          label={step === "wait" ? "ننتظره" : step === "close" ? "أغلقها" : "احفظ"}
          {...(!save.isPending && { onCancel: onClose })}
        />
      </form>
    </Dialog>
  );
}
