import type { AssignQuestion, BulkResult } from "@dahab/shared";
import { counted } from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { CheckLine, Notice, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { groupsOf, type Reason } from "./bulk-groups";

/** فوقها العدد يكفي، والأرقام تُفتح لمن يريدها */
const NAMED = 3;

function Numbers({ numbers }: { numbers: readonly string[] }) {
  const links = (
    <span className="flex flex-wrap gap-x-3 text-ink">
      {numbers.map((number) => (
        <Link key={number} href={`/shipments/${number}`} target="_blank" className={textLink}>
          <bdi dir="ltr" className="tabular-nums">
            {number}
          </bdi>
        </Link>
      ))}
    </span>
  );
  if (numbers.length <= NAMED) return links;
  return (
    <details>
      <summary className="min-h-8 content-center font-semibold text-link">اعرض أرقامها</summary>
      <div className="max-h-40 overflow-y-auto">{links}</div>
    </details>
  );
}

const Because = ({ reason: { message, numbers } }: { reason: Reason }) => (
  <li>
    <span className="text-ink">
      {message}: <b>{formatNumber(numbers.length)}</b>
    </span>
    <Numbers numbers={numbers} />
  </li>
);

/** ما سيحدث، أو ما حدث: ثلاث مجموعات، ولكل ما لا يتغير سببه */
export function BulkAnswer({
  result,
  isDone,
  effect,
  accepted,
  onAccept,
}: {
  result: BulkResult;
  isDone: boolean;
  /** ماذا يعني التغيير لمن تغيرت */
  effect: ReactNode;
  accepted: readonly AssignQuestion[];
  onAccept: (question: AssignQuestion, on: boolean) => void;
}) {
  const { changes, questions, answers, refused, failed } = groupsOf(result.items);
  const agreed = accepted.filter((code) => !questions.some((question) => question.code === code));
  const decisions = questions.reduce((sum, { numbers }) => sum + numbers.length, answers.length);
  const refusals = refused.reduce((sum, { numbers }) => sum + numbers.length, 0);
  return (
    <div className="grid gap-3" aria-live="polite">
      {(changes.length > 0 || isDone) && (
        <Notice tone={changes.length > 0 ? "good" : "neutral"}>
          <b className="block text-base">
            {isDone ? "تغيرت" : "تتغير"} {counted(changes.length, "shipment")}
          </b>
          {changes.length > 0 && <span className="text-ink">{effect}</span>}
        </Notice>
      )}
      {(decisions > 0 || agreed.length > 0) && (
        <Notice tone="warn">
          {decisions > 0 && (
            <b className="block text-base">تنتظر قراراً {counted(decisions, "shipment")}</b>
          )}
          {!isDone &&
            agreed.map((code) => (
              <Agree key={code} code={code} isOn onAccept={onAccept}>
                موافق: {ACCEPT_LABELS[code]}
              </Agree>
            ))}
          {questions.map(({ code, message, numbers }) => (
            <div key={code} className="text-ink">
              {isDone ? (
                <p>
                  {message}: <b>{formatNumber(numbers.length)}</b>
                </p>
              ) : (
                <Agree code={code} isOn={accepted.includes(code)} onAccept={onAccept}>
                  {message}: <b>{formatNumber(numbers.length)}</b>. {ACCEPT_LABELS[code]}
                </Agree>
              )}
              <Numbers numbers={numbers} />
            </div>
          ))}
          {answers.length > 0 && (
            <div className="text-ink">
              بلا جواب من الزبون أو التاجر: <b>{formatNumber(answers.length)}</b>. سجّل اتصالاً من
              صفحة الشحنة أولاً
              <Numbers numbers={answers} />
            </div>
          )}
        </Notice>
      )}
      {refusals > 0 && (
        <Notice tone="bad">
          <b className="block text-base">
            {isDone ? "لم تتغير" : "لا تتغير"} {counted(refusals, "shipment")}
          </b>
          <ul className="grid gap-1.5">
            {refused.map((reason) => (
              <Because key={reason.message} reason={reason} />
            ))}
          </ul>
        </Notice>
      )}
      {failed.length > 0 && (
        <Notice tone="bad">
          <b className="block text-base">حدث خطأ عندنا في {counted(failed.length, "shipment")}</b>
          <span className="text-ink">لم تتغير. أعد المحاولة عليها</span>
          <Numbers numbers={failed} />
        </Notice>
      )}
    </div>
  );
}

/** ما يضغطه من وافق على سؤال الإسناد */
export const ACCEPT_LABELS: Record<AssignQuestion, string> = {
  planned_elsewhere: "انقلها إلى هذا المندوب",
  over_load: "أعطه إياها فوق حمولته",
  cash_full: "أعطه إياها، ويسلّم نقده قبل أن يخرج",
};

function Agree({
  code,
  isOn,
  onAccept,
  children,
}: {
  code: AssignQuestion;
  isOn: boolean;
  onAccept: (question: AssignQuestion, on: boolean) => void;
  children: ReactNode;
}) {
  return (
    <CheckLine checked={isOn} onChange={(on) => onAccept(code, on)}>
      <span className="text-ink">{children}</span>
    </CheckLine>
  );
}
