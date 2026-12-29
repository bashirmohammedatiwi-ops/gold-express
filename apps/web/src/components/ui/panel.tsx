import clsx from "clsx";
import type { ReactNode } from "react";

export function Panel({
  id,
  className,
  waiting = false,
  children,
}: {
  /** يُنزل إليها من رابط في الصفحة نفسها */
  id?: string;
  className?: string | undefined;
  /** إطار ذهبي للبطاقة التي تنتظر فعلاً الآن */
  waiting?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className={clsx("card min-w-0", id && "scroll-mt-5", waiting && "border-gold!", className)}
    >
      {children}
    </section>
  );
}

export function PanelTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-5 pt-3.5 pb-2">
      <h2 className="flex items-center gap-2.5 text-base before:h-5 before:w-1 before:shrink-0 before:rounded-full before:bg-gold sm:text-lg">
        {children}
      </h2>
      {aside}
    </div>
  );
}
