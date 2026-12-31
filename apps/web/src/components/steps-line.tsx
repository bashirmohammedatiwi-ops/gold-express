import clsx from "clsx";
import Link from "next/link";
import type { ReactNode } from "react";

export interface LineStep {
  label: string;
  note?: ReactNode;
  state: "done" | "now" | "next";
  /** أين يُعمل عليها */
  href?: string;
}

/** خطوات عمل واحد، على الأزرق أو على الأبيض: ما تم، وما الآن، وما بقي. الأخضر على الأزرق أفتح، وإلا غاب فيه */
export function StepsLine({
  label,
  steps,
  isDone = false,
}: {
  label: string;
  steps: readonly LineStep[];
  /** الخطوة الأخيرة تمت، فلا شيء ينتظر */
  isDone?: boolean;
}) {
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
                step.state === "next"
                  ? "bg-line over-blue:bg-white/30"
                  : "bg-brand over-blue:bg-white",
              )}
            />
          )}
          <span
            aria-hidden
            className={clsx("block rotate-45", {
              "my-0.5 size-3.5 rounded-[2.5px] bg-brand over-blue:bg-white": step.state === "done",
              "size-4.5 rounded-sm": step.state === "now",
              [isDone ? "bg-good over-blue:bg-[#7be0b0]" : "bg-gold"]: step.state === "now",
              "my-0.5 size-3.5 rounded-[2.5px] border-2 border-control-line over-blue:border-white/60":
                step.state === "next",
            })}
          />
          <span
            className={clsx(
              "text-[min(var(--text-xs),4.2vw)]",
              step.state === "now" ? "font-bold" : "text-muted over-blue:text-on-brand-muted",
            )}
          >
            {step.href ? (
              // المساحة كلها تُضغط، من المعيّن إلى الملاحظة
              <Link
                prefetch={false}
                href={step.href}
                className="after:absolute after:inset-0 hover:underline"
              >
                {step.label}
              </Link>
            ) : (
              step.label
            )}
            {step.note && <span className="block tabular-nums">{step.note}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}
