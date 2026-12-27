import {
  type CustomerProblemKind,
  customerProblemOf,
  type Tracking,
  type TrackReportSent,
} from "@dahab/shared";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, FormError, fieldErrors, TextArea } from "@/components/ui";
import { api } from "@/lib/api";
import { formObject } from "@/lib/form";
import { DigitsField } from "./digits-field";
import { PhoneLink } from "./phone-link";
import { savedKeys, saveKey } from "./report-keys";
import { isLinkStopped, Stopped } from "./stopped";
import { TrackFrame, TrackPaper } from "./track-frame";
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
        body: { requestId, problem, keys: savedKeys(token), ...body },
      });
      if (key) saveKey(token, key);
      return key;
    },
    (key, fresh) => {
      if (key === null) return;
      const ticket = fresh?.reports.find((report) => report.key === key);
      if (ticket) replace(`ticket=${ticket.id}`);
      else home();
    },
  );
  if (send.data === null) return <Added shipment={shipment} onHome={home} />;
  const errors = fieldErrors(send.error);
  const chosen = problem && customerProblemOf(problem);
  return (
    <TrackPaper title="ما المشكلة؟" description={`طلبك من ${shipment.shopName}`}>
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
          <fieldset className="flex flex-col gap-2.5">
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
              <Button type="submit" variant="gold" size="main" busy={send.isPending}>
                أرسل: {chosen.label}
              </Button>
            </>
          )}
        </form>
      )}
    </TrackPaper>
  );
}

/** البلاغ مفتوح من هاتف آخر، ومن يكتب هنا لا يقرؤه */
function Added({ shipment, onHome }: { shipment: Tracking; onHome: () => void }) {
  return (
    <TrackFrame
      shopName={shipment.shopName}
      title="وصلنا ما كتبته"
      footer={
        <Button variant="gold" size="main" onClick={onHome}>
          ارجع إلى شحنتك
        </Button>
      }
    >
      <section className="card flex flex-col gap-3 p-4.5">
        <p>على هذه الشحنة بلاغ مفتوح من هاتف آخر، فأضفنا كلامك إليه. نتصل بصاحب الطلب ونتأكد.</p>
        {shipment.helpPhone && <PhoneLink phone={shipment.helpPhone}>اتصل بنا</PhoneLink>}
      </section>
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
    <label className="relative flex min-h-15 cursor-pointer items-center gap-3 rounded-panel border-2 border-transparent bg-sand px-4 py-2.5 leading-snug has-checked:border-brand has-checked:bg-brand-tint has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-link">
      <span className="flex-1">
        <b className="block font-semibold">{label}</b>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
      <input
        type="radio"
        name="problem"
        checked={isChosen}
        onChange={() => onChoose(kind)}
        className="me-1 size-3.5 shrink-0 rotate-45 appearance-none rounded-[3px] border-2 border-control-line outline-none checked:border-gold checked:bg-gold"
      />
    </label>
  );
}
