"use client";

import { toLatinDigits } from "@dahab/shared";
import clsx from "clsx";
import { useId, useState } from "react";

/** أرقام قليلة تُقرأ واحداً واحداً. حقل واحد فوق الخانات، فاللصق وقارئ الشاشة يعملان كالعادة */
export function DigitBoxes({
  label,
  hint,
  error,
  name,
  length,
}: {
  label: string;
  hint: string;
  error: string | undefined;
  name: string;
  length: number;
}) {
  const id = useId();
  const [value, setValue] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <div dir="ltr" className="group relative flex justify-center gap-2.5">
        {Array.from({ length }, (_, at) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: الخانة هي موضعها
            key={at}
            aria-hidden
            className={clsx(
              "figure grid h-15.5 max-w-15 flex-1 place-items-center rounded-2xl border-[1.5px] bg-sand text-2xl",
              error ? "border-bad" : "border-control-line",
              at === Math.min(value.length, length - 1) &&
                "group-focus-within:border-3 group-focus-within:border-gold",
            )}
          >
            {value[at]}
          </span>
        ))}
        <input
          id={id}
          name={name}
          value={value}
          onChange={(event) =>
            setValue(toLatinDigits(event.target.value).replace(/\D/g, "").slice(0, length))
          }
          required
          minLength={length}
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-note`}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        />
      </div>
      <p id={`${id}-note`} className={clsx("text-xs", error ? "text-bad" : "text-muted")}>
        {error ?? hint}
      </p>
    </div>
  );
}
