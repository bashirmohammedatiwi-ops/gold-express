import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { textLink } from "./ui";

/** أين نحن داخل شاشة تُفتح أرقامها: من الأعم إلى المفتوح الآن، وكل واحد يُرجع إليه */
export function Trail({
  steps,
  children,
}: {
  steps: readonly (readonly [label: string, href: string])[];
  /** المفتوح الآن */
  children: ReactNode;
}) {
  return (
    <nav aria-label="أين أنت" className="flex flex-wrap items-center gap-1.5">
      {steps.map(([label, href]) => (
        <Fragment key={href}>
          <Link href={href} className={textLink}>
            {label}
          </Link>
          <ChevronLeft aria-hidden className="size-4 text-muted" />
        </Fragment>
      ))}
      <b aria-current="page">{children}</b>
    </nav>
  );
}
