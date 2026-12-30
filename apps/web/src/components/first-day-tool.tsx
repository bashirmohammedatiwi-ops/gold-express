"use client";

import { Sunrise } from "lucide-react";
import Link from "next/link";
import { Popover } from "radix-ui";
import type { FirstDay } from "@/features/help/first-day";
import { SHEET, TOOL } from "./screen-tools-style";

/** في رئيسية كل عمل: ماذا يفعل في أول يوم، وكل سطر يفتح شاشته */
export function FirstDayTool({ steps }: { steps: FirstDay }) {
  return (
    <Popover.Root>
      <Popover.Trigger className={TOOL}>
        <Sunrise aria-hidden className="size-4.5" />
        يومك الأول
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          aria-label="يومك الأول"
          align="start"
          sideOffset={6}
          collisionPadding={12}
          className={SHEET}
        >
          <ol className="-m-1.5 flex flex-col">
            {steps.map(({ text, href, destination }, index) => (
              <li key={text} className="flex gap-3 rounded-field p-1.5">
                <span
                  aria-hidden
                  className="grid size-6.5 shrink-0 place-items-center rounded-pill bg-brand-tint text-sm font-bold text-link tabular-nums"
                >
                  {index + 1}
                </span>
                {href ? (
                  <Popover.Close asChild>
                    <Link
                      prefetch={false}
                      href={href}
                      className="text-link underline-offset-4 hover:underline"
                    >
                      {destination && (
                        <span aria-hidden className="block text-xs font-semibold text-muted">
                          {destination} ←
                        </span>
                      )}
                      {text}
                    </Link>
                  </Popover.Close>
                ) : (
                  <span>{text}</span>
                )}
              </li>
            ))}
          </ol>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
