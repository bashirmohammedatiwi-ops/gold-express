import { type CustomerProblemKind, customerProblemOf, type TrackReportSent } from "@dahab/shared";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, FormError, fieldErrors, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { DigitsField } from "./digits-field";
import { saveKey } from "./report-keys";
import { isLinkStopped, Stopped } from "./stopped";
import { TrackFrame } from "./track-frame";
import { type TrackProps, useStep, useTrackAction } from "./use-tracking";

/** ما المشكلة، وماذا حدث، وآخر هاتفه. زر واحد باسم ما اختاره */
export function ReportStep({ token, shipment }: TrackProps) {
  const { home, replace } = useStep();
  const asked = useSearchParams().get("report");
  const [problem, setProblem] = useState<CustomerProblemKind | undefined>(() =>
    shipment.problems.find((kind) => kind === asked),
  );
  // ضغطة ثانية بعد انقطاع هي البلاغ نفسه
  const [requestId] = useState(() => crypto.randomUUID());
  const send = useTrackAction(
    token,
    async (body: object) => {
      const { key } = await api<TrackReportSent>(`/track/${token}/reports`, {
        method: "POST",
        body: { requestId, problem, ...body },
      });
      saveKey(token, key);
      return key;
    },
    (key, fresh) => {
      const ticket = fresh?.reports.find((report) => report.key === key);
      if (ticket) replace(`ticket=${ticket.id}`);
      else home();
    },
  );
  const errors = fieldErrors(send.error);
  const chosen = problem && customerProblemOf(problem);
  return (
    <TrackFrame
      eyebrow={`طلبك من ${shipment.shopName}`}
      title="ما المشكلة؟"
      footer={
        <Button variant="quiet" size="main" className="w-full" onClick={home}>
          ارجع إلى شحنتك
        </Button>
      }
    >
      {shipment.isStopped || isLinkStopped(send.error) ? (
        <Stopped what="البلاغ" phone={shipment.helpPhone} />
      ) : (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            const { digits, text } = formObject(event);
            send.mutate({ digits, text: text || null });
          }}
        >
          <fieldset className="card divide-y divide-line px-4.5">
            <legend className="sr-only">المشكلة</legend>
            {shipment.problems.map((kind) => (
              <Problem key={kind} kind={kind} isChosen={kind === problem} onChoose={setProblem} />
            ))}
          </fieldset>
          {chosen && (
            <>
              <TextArea
                label={chosen.needsText ? "اكتب ما حدث" : "اكتب ما حدث، اختياري"}
                name="text"
                required={chosen.needsText ?? false}
                maxLength={1000}
                error={errors.text}
              />
              <DigitsField error={errors.digits} />
              <p className="text-sm text-muted">لا نطلب منك رمزاً أو مبلغاً في رسالة أو مكالمة.</p>
              <FormError error={send.error} />
              <Button type="submit" size="main" busy={send.isPending}>
                أرسل: {chosen.label}
              </Button>
            </>
          )}
        </form>
      )}
    </TrackFrame>
  );
}

function Problem({
  kind,
  isChosen,
  onChoose,
}: {
  kind: CustomerProblemKind;
  isChosen: boolean;
  onChoose: (kind: CustomerProblemKind) => void;
}) {
  const { label, hint } = customerProblemOf(kind);
  return (
    <label className="flex min-h-16 cursor-pointer items-center gap-3 py-3">
      <input
        type="radio"
        name="problem"
        checked={isChosen}
        onChange={() => onChoose(kind)}
        className="size-5 shrink-0 accent-link"
      />
      <span>
        <b className="block">{label}</b>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}
