import type { AssignQuestion, BulkResult } from "@dahab/shared";
import { can, counted } from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { CheckLine, Notice, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { groupsOf, type Reason } from "./bulk-groups";

/** فوقها العدد يكفي، والأرقام تُفتح لمن يريدها */
const NAMED = 3;

function Numbers({ numbers, label }: { numbers: readonly string[]; label?: string }) {
  const mayOpen = can(useMe(), "shipments.read");
  const links = (
    <span className="flex flex-wrap gap-x-3 text-ink">
      {numbers.map((number) =>
        !mayOpen ? (
          <bdi key={number} dir="ltr">
            {number}
          </bdi>
        ) : (
          <Link
            prefetch={false}
            rel="noreferrer"
            key={number}
            href={`/shipments/${number}`}
            target="_blank"
            className={textLink}
          >
            <bdi dir="ltr" className="tabular-nums">
              {number}
            </bdi>
          </Link>
        ),
      )}
    </span>
  );
  if (!label && numbers.length <= NAMED) return links;
  return (
    <details>
      <summary className="min-h-8 content-center font-semibold text-link">
        {label ?? "اعرض أرقامها"}
      </summary>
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
  skipped = [],
  effect,
  accepted,
  onAccept,
}: {
  result: BulkResult;
  isDone: boolean;
  skipped?: readonly string[];
  /** ماذا يعني التغيير لمن تغيرت */
  effect: ReactNode;
  accepted: readonly AssignQuestion[];
  onAccept: (question: AssignQuestion, on: boolean) => void;
}) {
  const omitted = new Set(isDone ? skipped : []);
  const sent = result.items.filter(({ number }) => !omitted.has(number));
  const { changes, questions, answers, refused, failed } = groupsOf(sent);
  const previous = new Map<string, Reason>();
  for (const { number, code, message, outcome } of result.items) {
    if (!omitted.has(number)) continue;
    const reason =
      message ||
      (outcome === "failed"
        ? "تعذّر فحص الشحنة"
        : outcome === "waits"
          ? "بانتظار جواب"
          : "غير جاهزة");
    const group = previous.get(reason);
    if (group) group.numbers.push(number);
    else previous.set(reason, { code: code ?? "", message: reason, numbers: [number] });
  }
  const agreed = accepted.filter((code) => !questions.some((question) => question.code === code));
  const decisions = questions.reduce((sum, { numbers }) => sum + numbers.length, answers.length);
  const refusals = refused.reduce((sum, { numbers }) => sum + numbers.length, 0);
  const stopped = refusals + failed.length;
  return (
    <div className="grid gap-3" aria-live="polite">
      <section aria-label={isDone ? "حصيلة التنفيذ" : "ملخص المعاينة"} className="grid gap-2">
        {omitted.size > 0 && (
          <b>
            أُرسلت للتنفيذ {formatNumber(sent.length)} من {formatNumber(result.items.length)}
          </b>
        )}
        <div aria-hidden className="flex h-2 overflow-hidden rounded-full">
          <span className="bg-good" style={{ flexGrow: changes.length }} />
          <span className="bg-gold" style={{ flexGrow: decisions }} />
          <span className="bg-bad" style={{ flexGrow: stopped }} />
        </div>
        <div className="flex flex-wrap justify-between gap-2 text-sm tabular-nums">
          <span>
            {isDone ? "تم التنفيذ" : "جاهز للتنفيذ"} <b>{formatNumber(changes.length)}</b>
          </span>
          <span>
            بانتظار قرار <b>{formatNumber(decisions)}</b>
          </span>
          <span>
            متعذر <b>{formatNumber(stopped)}</b>
          </span>
        </div>
        {!isDone && changes.length > 0 && changes.length < result.items.length && (
          <p className="text-sm font-semibold">سيُرسل الجاهز فقط. تبقى بقية الشحنات للمراجعة.</p>
        )}
      </section>
      {(changes.length > 0 || isDone) && (
        <Notice tone={changes.length > 0 ? "good" : "neutral"}>
          <b className="block text-base">
            {isDone ? "تغيرت" : "تتغير"} {counted(changes.length, "shipment")}
          </b>
          {changes.length > 0 && (
            <>
              <span className="text-ink">{effect}</span>
              <Numbers
                numbers={changes}
                label={isDone ? "أرقام الشحنات المنفذة" : "أرقام الشحنات الجاهزة"}
              />
            </>
          )}
        </Notice>
      )}
      {isDone && decisions + stopped > 0 && (
        <b>أُرسلت ولم تتغيّر: {formatNumber(decisions + stopped)}</b>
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
      {previous.size > 0 && (
        <section aria-label="لم تُرسل للتنفيذ">
          <Notice tone="neutral">
            <b className="block text-base">لم تُرسل للتنفيذ: {formatNumber(omitted.size)}</b>
            <p className="text-sm">
              الأسباب من المعاينة السابقة. أعد معاينة الباقي للتحقّق من حالتها الآن.
            </p>
            <ul className="grid gap-1.5">
              {Array.from(previous.values(), (reason) => (
                <Because key={reason.message} reason={reason} />
              ))}
            </ul>
          </Notice>
        </section>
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
