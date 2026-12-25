import clsx from "clsx";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

/** رأس الشاشة ومحتواها. hero للشاشات التي يقودها رقم أو حالة، وheader ما تحته من أرقام */
export function Page({
  title,
  description,
  back,
  hero = false,
  actions,
  header,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  back?: { href: string; label: string };
  hero?: boolean;
  actions?: ReactNode;
  header?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header
        className={clsx(
          "flex flex-col gap-6 px-4 py-6 lg:px-8",
          hero ? "bg-hero on-blue" : "border-b border-line",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-4">
          <div className="flex min-w-0 items-center gap-3">
            {back && (
              <Link
                href={back.href}
                aria-label={back.label}
                className="grid size-11 shrink-0 place-items-center rounded-control hover:bg-brand-deep hover:text-white"
              >
                <ArrowRight aria-hidden className="size-5" />
              </Link>
            )}
            <div className="min-w-0">
              <h1 className="text-[1.7rem] leading-normal">{title}</h1>
              {description && (
                <p className={hero ? "text-on-brand-muted" : "text-muted"}>{description}</p>
              )}
            </div>
          </div>
          {actions && (
            <div className="flex flex-wrap items-center gap-2.5 max-sm:w-full">{actions}</div>
          )}
        </div>
        {header}
      </header>
      <div className="flex flex-col gap-6 px-4 py-6 lg:px-8">{children}</div>
    </>
  );
}

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <section className={clsx("min-w-0 rounded-panel border border-line bg-panel", className)}>
      {children}
    </section>
  );
}

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
      <h2 className="text-lg">{children}</h2>
      {aside}
    </div>
  );
}
