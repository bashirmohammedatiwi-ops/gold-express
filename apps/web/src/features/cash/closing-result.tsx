"use client";

import { type CashClosing, CLOSING_ANSWER_LABELS, counted } from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, FormError, Lines, Notice, WorkPanel } from "@/components/ui";
import { api } from "@/lib/api";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { CountLines, Difference } from "./difference";
import { reviewed } from "./use-courier-count";

/** بعد تثبيت العدّ يظهر المطلوب. الفرق ينتظر جواب المندوب أو حضور المشرف قبل أن يُستلم */
export function ClosingResult({
  closing,
  onRecount,
  next,
}: {
  closing: CashClosing;
  onRecount: () => void;
  /** زر المندوب التالي بعد الاستلام */
  next?: ReactNode;
}) {
  const { canRecount, canWitness, closedAt } = closing;
  return (
    <WorkPanel
      actions={
        closedAt
          ? next
          : (canWitness || canRecount) && (
              <>
                {canWitness && (
                  <WitnessButton key={JSON.stringify(reviewed(closing))} closing={closing} />
                )}
                {canRecount && (
                  <Button size="main" variant="secondary" onClick={onRecount}>
                    عدّ مرة ثانية
                  </Button>
                )}
              </>
            )
      }
    >
      <CountLines counts={closing.counts} />
      <Lines
        items={[
          [
            `قبض من ${counted(closing.shipments, "shipment", "object")}`,
            formatNumber(closing.owed),
          ],
          ["عمولته، يأخذها من نقده", formatNumber(-closing.commission)],
          ["المطلوب منه", formatNumber(closing.expected)],
        ]}
      />
      {closing.hasSalary && (
        <p className="text-muted">له راتب شهري يُدفع له وحده، فلا يأخذه من هذا النقد.</p>
      )}
      <Difference amount={closing.difference} />
      <State closing={closing} />
    </WorkPanel>
  );
}

function State({ closing }: { closing: CashClosing }) {
  const { closedAt, witnessName, caseId, answer, answerUntil, note } = closing;
  if (closedAt) {
    return (
      <p className="text-muted">
        استُلم {formatMoment(closedAt)}، عدّه {closing.cashierName}
        {witnessName && `، وحضر ${witnessName}`}
        {caseId !== null && ". فُتحت قضية بالفرق"}
        {note && `. ${note}`}
      </p>
    );
  }
  if (answer) return <Notice tone="warn">{CLOSING_ANSWER_LABELS[answer]}</Notice>;
  return (
    <Notice tone="warn">
      وصل العدّ {closing.courierName} على هاتفه، وننتظر جوابه
      {answerUntil && ` حتى ${formatMoment(answerUntil)}`}. بعدها ينهيه المشرف بحضوره.
    </Notice>
  );
}

/** قبل نهاية المهلة يلزم سبب، وبعدها يكفي حضوره */
function WitnessButton({ closing }: { closing: CashClosing }) {
  const { id, answer, answerUntil } = closing;
  const expectedUserId = useMe().id;
  const review = reviewed(closing);
  const [asking, setAsking] = useState(false);
  const path = `/cash-closings/${id}/witness`;
  const save = useSave(() =>
    api(path, { method: "POST", expectedUserId, body: { note: null, review } }),
  );
  const isEarly = answer === null && answerUntil !== null && new Date(answerUntil) > new Date();
  return (
    <>
      <Button
        size="main"
        variant="gold"
        busy={save.isPending}
        onClick={() => (isEarly ? setAsking(true) : save.mutate(undefined))}
      >
        استلمه بحضوري
      </Button>
      <FormError error={save.error} />
      {asking && (
        <NoteDialog
          path={path}
          expectedUserId={expectedUserId}
          body={{ review }}
          title="استلام قبل جواب المندوب"
          label="لماذا لم تنتظروا جوابه؟"
          action="استلمه"
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
