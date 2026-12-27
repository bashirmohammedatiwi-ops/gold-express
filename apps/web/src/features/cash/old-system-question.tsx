"use client";

import type { CashCount } from "@dahab/shared";
import { TextField } from "@/components/ui";

/** undefined قبل أن يجيب */
export interface OldSystemAnswer {
  isCounted: boolean | undefined;
  witnessName: string;
}
export const NOT_ANSWERED: OldSystemAnswer = { isCounted: undefined, witnessName: "" };

const CHOICES = [
  [true, "نعم، عُدّ معه"],
  [false, "لا، يُعدّ وحده"],
] as const;

/** فرع يعمل بنظامين: العدّ للجديد وحده، ونقد القديم الذي لم يُعدّ معه قد يسد نقصاً هنا ثم يعود */
export function OldSystemQuestion({
  answer,
  onChange,
  witnessError,
}: {
  answer: OldSystemAnswer;
  onChange: (answer: OldSystemAnswer) => void;
  witnessError: string | undefined;
}) {
  return (
    <fieldset className="grid gap-3 border-t border-line pt-3">
      <legend className="sr-only">نقد النظام القديم</legend>
      <p>
        <b className="block">هل عُدّ نقد القديم في الجلسة نفسها؟</b>
        <span className="text-muted">ما كتبته فوق لنقد هذا النظام وحده.</span>
      </p>
      <div className="flex flex-wrap gap-x-6">
        {CHOICES.map(([value, label]) => (
          <label key={label} className="flex min-h-11 items-center gap-2.5">
            <input
              type="radio"
              name="old-system"
              checked={answer.isCounted === value}
              onChange={() => onChange({ ...answer, isCounted: value })}
              className="size-5 shrink-0 accent-brand"
            />
            {label}
          </label>
        ))}
      </div>
      {answer.isCounted && (
        <TextField
          label="من حضر عدّه"
          value={answer.witnessName}
          onChange={(event) => onChange({ ...answer, witnessName: event.target.value })}
          error={witnessError}
        />
      )}
    </fieldset>
  );
}

export const oldSystemText = ({ oldSystem }: CashCount): string | null => {
  if (oldSystem === null) return null;
  return oldSystem.isCounted ? `عُدّ القديم أمام ${oldSystem.witnessName}` : "لم يُعدّ القديم معه";
};
