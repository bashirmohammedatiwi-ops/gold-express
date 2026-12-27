"use client";

import {
  addDays,
  CALL_RESULTS,
  type CallBody,
  type CallResult,
  callResult,
  type FollowUpTask,
  isRefusal,
  REFUSALS,
  resultsFor,
} from "@dahab/shared";
import { type ReactNode, useState } from "react";
import { AmountField, Button, Notice, TextArea, TextField } from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatNumber, formatWeekday, isoDate } from "@/lib/format";

export type CallInput = CallBody;

/** ما يُكتب بعد اختياره، وما يُطلب فيه */
const FIELDS = {
  phone: { label: "الرقم الآخر", action: "احفظ الرقم" },
  note: { label: "العنوان كما قاله", action: "احفظ العنوان" },
};

/** «ماذا قال؟»: أكثر النتائج تُحفظ بضغطة، وبعضها يسأل سؤالاً واحداً بعدها */
export function CallResults({
  task,
  busy,
  onSave,
}: {
  task: FollowUpTask;
  busy: boolean;
  onSave: (call: CallInput) => void;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const [asked, setAsked] = useState<CallResult | "refused">();
  const results = resultsFor(task.party, task.kind);
  const save = (result: CallResult, said: Partial<CallInput> = {}) =>
    onSave({
      requestId,
      party: task.party,
      result,
      postponedTo: null,
      phone: null,
      note: null,
      ...said,
    });
  const choose = (result: CallResult) => {
    const { needs, next } = callResult(result);
    if (needs || next === "return") setAsked(result);
    else save(result);
  };
  return (
    <>
      <Question text="ماذا قال؟">
        {results
          .filter((result) => !isRefusal(result))
          .map((result) => (
            <Choice
              key={result}
              pressed={asked === result}
              busy={busy}
              onPick={() => choose(result)}
            >
              {CALL_RESULTS[result].label}
            </Choice>
          ))}
        {results.some(isRefusal) && (
          <Choice pressed={asked === "refused"} busy={busy} onPick={() => setAsked("refused")}>
            رفض
          </Choice>
        )}
      </Question>
      {asked === "refused" && (
        <Question text="كيف رفض؟">
          {REFUSALS.map((result) => (
            <Choice key={result} busy={busy} onPick={() => save(result)}>
              {CALL_RESULTS[result].label}
            </Choice>
          ))}
        </Question>
      )}
      {asked && asked !== "refused" && (
        <Needed result={asked} task={task} busy={busy} onSave={(said) => save(asked, said)} />
      )}
    </>
  );
}

function Needed({
  result,
  task,
  busy,
  onSave,
}: {
  result: CallResult;
  task: FollowUpTask;
  busy: boolean;
  onSave: (said: Partial<CallInput>) => void;
}) {
  const { needs } = callResult(result);
  if (needs === "date") {
    const days = daysOf(task);
    if (days.length === 0) {
      return (
        <p role="alert" className="text-bad">
          انتهت أيام تأجيلها. تبقى مع المندوب لزيارتها، أو يقرر التاجر.
        </p>
      );
    }
    return (
      <Question text="أي يوم؟">
        {days.map((day) => (
          <Choice key={day} busy={busy} onPick={() => onSave({ postponedTo: day })}>
            {dayName(day)}
          </Choice>
        ))}
      </Question>
    );
  }
  if (needs === "cash") {
    return (
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          const { cash, note = null } = formObject(event);
          onSave({ cash: Number(cash), note });
        }}
      >
        <AmountField
          label="كم قبضت الشركة؟"
          name="cash"
          min={0}
          max={task.codAmount - 1}
          hint={`مبلغها عندنا ${formatNumber(task.codAmount)}`}
        />
        <TextArea label="ماذا قال التاجر؟" name="note" required />
        <Notice tone="neutral">
          تُفتح قضية عند الإدارة العامة لتقرر من يدفع الفرق. لا يتحمله التاجر.
        </Notice>
        <Button type="submit" variant="gold" size="main" busy={busy}>
          افتح القضية
        </Button>
      </form>
    );
  }
  if (needs === "phone" || needs === "note") {
    const { label, action } = FIELDS[needs];
    return (
      <form
        className="grid gap-3"
        onSubmit={(event) => onSave({ [needs]: formObject(event)[needs] })}
      >
        {needs === "phone" ? (
          <TextField label={label} name="phone" type="tel" dir="ltr" required />
        ) : (
          <TextArea label={label} name="note" required />
        )}
        <Button type="submit" variant="gold" size="main" busy={busy}>
          {action}
        </Button>
      </form>
    );
  }
  return (
    <Button variant="gold" size="main" busy={busy} onClick={() => onSave({})}>
      أكّد أنها راجعة إلى التاجر
    </Button>
  );
}

const daysOf = ({ dateFrom, dateUntil }: FollowUpTask): string[] => {
  const days: string[] = [];
  for (let day = dateFrom; dateUntil !== null && day <= dateUntil; day = addDays(day, 1)) {
    days.push(day);
  }
  return days;
};
function dayName(day: string): string {
  if (day === isoDate()) return "اليوم";
  return day === isoDate(1) ? "غداً" : formatWeekday(day);
}

const Question = ({ text, children }: { text: string; children: ReactNode }) => (
  <fieldset>
    <legend className="mb-2.5 text-lg font-bold">{text}</legend>
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">{children}</div>
  </fieldset>
);

const Choice = ({
  pressed,
  busy,
  onPick,
  children,
}: {
  pressed?: boolean;
  busy: boolean;
  onPick: () => void;
  children: ReactNode;
}) => (
  <Button
    size="main"
    variant={pressed ? "primary" : "secondary"}
    className="whitespace-normal!"
    aria-pressed={pressed}
    disabled={busy}
    onClick={onPick}
  >
    {children}
  </Button>
);
