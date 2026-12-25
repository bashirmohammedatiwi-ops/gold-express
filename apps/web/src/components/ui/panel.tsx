import clsx from "clsx";
import type { ReactNode } from "react";

export function Panel({
  className,
  waiting = false,
  children,
}: {
  className?: string | undefined;
  /** إطار ذهبي للبطاقة التي تنتظر فعلاً الآن */
  waiting?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={clsx("card min-w-0", waiting && "border-gold!", className)}>
      {children}
    </section>
  );
}

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-5 pt-3.5 pb-2">
      <h2 className="text-lg">{children}</h2>
      {aside}
    </div>
  );
}
