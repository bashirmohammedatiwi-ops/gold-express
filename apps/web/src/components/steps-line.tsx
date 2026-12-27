import clsx from "clsx";
import type { ReactNode } from "react";

export interface LineStep {
  label: string;
  note?: ReactNode;
  state: "done" | "now" | "next";
}

/** خطوات عمل واحد داخل الرأس الأزرق: ما تم، وما الآن، وما بقي */
export function StepsLine({ label, steps }: { label: string; steps: readonly LineStep[] }) {
  return (
    <ol aria-label={label} className="flex">
      {steps.map((step, index) => (
        <li
          key={step.label}
          aria-current={step.state === "now" ? "step" : undefined}
          className="relative flex flex-1 flex-col items-center gap-2 text-center"
        >
          {index > 0 && (
            <span
              aria-hidden
              className={clsx(
                "absolute start-[calc(-50%+1rem)] end-[calc(50%+1rem)] top-2 h-0.5",
                step.state === "next" ? "bg-white/30" : "bg-white",
              )}
            />
          )}
          <span
            aria-hidden
            className={clsx("my-0.5 block size-3.5 rotate-45", {
              "bg-white": step.state === "done",
              "bg-gold": step.state === "now",
              "border border-white/60": step.state === "next",
            })}
          />
          <span
            className={clsx("text-xs", step.state === "now" ? "font-bold" : "text-on-brand-muted")}
          >
            {step.label}
            {step.note && <span className="block tabular-nums">{step.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
