import clsx from "clsx";
import type { ReactNode } from "react";

/** وصل: ورقة أعلاها لمن وأين، وكعبها كم. بلا أحدهما هي ورقة عادية */
export function Ticket({
  children,
  stub,
  isOnBlue = false,
}: {
  children?: ReactNode;
  stub?: ReactNode;
  /** ما خلفها أزرق، فثقباها بلونه */
  isOnBlue?: boolean;
}) {
  return (
    <section
      className={clsx(
        "rounded-panel bg-panel py-4.5",
        isOnBlue
          ? "shadow-ticket [--behind:var(--color-hero)]"
          : "border border-line [--behind:var(--color-page)]",
      )}
    >
      {children && <div className="px-4.5">{children}</div>}
      {children && stub && <Tear isOnBlue={isOnBlue} />}
      {stub && <div className="px-4.5">{stub}</div>}
    </section>
  );
}

const HOLE = "absolute size-6.5 rounded-full bg-(--behind)";
/** على الأبيض يلتف حد البطاقة حول الثقبين */
const Tear = ({ isOnBlue }: { isOnBlue: boolean }) => (
  <div aria-hidden className="relative -mx-px flex h-6.5 items-center overflow-hidden">
    <span className={clsx(HOLE, "-start-3.25", !isOnBlue && "border border-line")} />
    <span className="mx-5 flex-1 border-t-[2.5px] border-dotted border-control-line/65" />
    <span className={clsx(HOLE, "-end-3.25", !isOnBlue && "border border-line")} />
  </div>
);
