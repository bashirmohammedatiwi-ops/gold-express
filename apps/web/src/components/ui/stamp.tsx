import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

/** معيّن الشعار كبيراً وفيه علامة: تم، أو شيء ينقص */
export function Stamp({ icon: Icon, isGood = false }: { icon: LucideIcon; isGood?: boolean }) {
  return (
    <span
      aria-hidden
      className={clsx(
        "relative isolate mx-auto grid size-26 place-items-center before:absolute before:inset-3.5 before:-z-10 before:rotate-45 before:rounded-[20px]",
        isGood ? "text-white before:bg-[#0b7a4c]" : "text-on-gold before:bg-gold",
      )}
    >
      <Icon className="size-11" />
    </span>
  );
}
