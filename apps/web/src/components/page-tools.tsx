"use client";

import clsx from "clsx";
import { CircleHelp, RefreshCw } from "lucide-react";
import { usePathname } from "next/navigation";
import { Popover } from "radix-ui";
import { useState } from "react";
import { helpAt } from "@/features/help/screens";
import { formatTime } from "@/lib/format";
import { useIsRefreshing, useUpdatedAt } from "@/lib/freshness";
import { useShortcut } from "@/lib/shortcuts";
import { useQueryClient } from "@tanstack/react-query";

const TOOL =
  "flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-control px-2 text-on-brand-muted hover:bg-white/10 hover:text-white";

/** بجانب اسم كل شاشة: ما هي، ومن أي وقت أرقامها */
export function PageTools() {
  return (
    <div className="flex shrink-0 items-center">
      <ScreenHelpButton />
      <Freshness />
    </div>
  );
}

/** ثلاثة أسطر ومثال، من features/help/screens.ts. يُفتح بمفتاح ؟ أيضاً */
function ScreenHelpButton() {
  const help = helpAt(usePathname());
  const [open, setOpen] = useState(false);
  useShortcut(["?", "؟"], () => setOpen(true));
  if (!help) return null;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger aria-label="شرح الشاشة" title="شرح الشاشة" className={TOOL}>
        <CircleHelp aria-hidden className="size-5" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="شرح الشاشة"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className="on-panel z-40 w-96 max-w-[calc(100vw-1.5rem)] card p-5 shadow-ticket outline-none"
        >
          <ol className="flex flex-col gap-2.5">
            {help.lines.map((line, index) => (
              <li key={line} className="flex gap-3">
                <span
                  aria-hidden
                  className="mt-2 size-2 shrink-0 rotate-45 rounded-[1px] bg-link"
                />
                <span className={clsx(index === 0 && "font-semibold")}>{line}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-field bg-gold-wash px-3.5 py-2.5">
            <b className="text-gold-text">مثال: </b>
            {help.example}
          </p>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** وقت أقدم رقم في الشاشة. الضغط يحدّثها كلها */
function Freshness() {
  const client = useQueryClient();
  const at = useUpdatedAt();
  const isRefreshing = useIsRefreshing();
  if (at === 0) return null;
  const time = formatTime(at);
  return (
    <button
      type="button"
      onClick={() => client.refetchQueries({ type: "active" })}
      aria-label={`آخر تحديث ${time}. حدّث الآن`}
      title={`آخر تحديث ${time}. اضغط لتحدّث الآن`}
      className={clsx(TOOL, "text-xs tabular-nums")}
    >
      <RefreshCw
        aria-hidden
        className={clsx("size-4", isRefreshing && "animate-spin motion-reduce:animate-none")}
      />
      {time}
    </button>
  );
}
