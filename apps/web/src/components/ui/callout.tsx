import clsx from "clsx";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { IconTile, type TileTone } from "./rows";

/** أول ما يُعمل في الشاشة، وزره بجانبه. واحدة تكفي، فإذا كثرت لم تعد تُرى */
export function Callout({
  icon,
  tone = "warn",
  title,
  detail,
  actions,
}: {
  icon: LucideIcon;
  tone?: TileTone;
  title: ReactNode;
  detail?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section
      className={clsx(
        "flex flex-wrap items-center gap-x-4 gap-y-3 rounded-panel p-4.5",
        tone === "bad" ? "bg-bad-wash" : "bg-gold-wash",
      )}
    >
      <IconTile icon={icon} tone={tone} />
      <div className="min-w-0 flex-1 basis-52">
        <h2 className="text-lg">{title}</h2>
        {detail && <div>{detail}</div>}
      </div>
      {actions && (
        <div className="flex flex-wrap gap-2.5 max-sm:w-full max-sm:*:flex-1">{actions}</div>
      )}
    </section>
  );
}
