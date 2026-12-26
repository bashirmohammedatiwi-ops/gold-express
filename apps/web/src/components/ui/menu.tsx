"use client";

import { ChevronDown } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import type { ReactNode } from "react";

/** أفعال أو شاشات لا تلزم كل يوم، خلف زر واحد. الأسهم ومفتاح الخروج تعمل فيها */
export function Menu({
  label,
  className,
  children,
}: {
  label: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <DropdownMenu.Root modal={false} dir="rtl">
      <DropdownMenu.Trigger className={className}>
        {label}
        <ChevronDown aria-hidden className="size-4" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          collisionPadding={12}
          className="z-40 min-w-48 card p-1.5 text-ink"
        >
          {children}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const ITEM =
  "flex min-h-11 w-full items-center rounded-control px-3 font-semibold outline-none data-highlighted:bg-brand-tint data-highlighted:text-link";

export const MenuButton = ({ onPick, children }: { onPick: () => void; children: ReactNode }) => (
  <DropdownMenu.Item onSelect={onPick} className={ITEM}>
    {children}
  </DropdownMenu.Item>
);

/** رابط يحمله العنصر المعطى، فيعمل فتحه في تبويب جديد */
export const MenuLink = ({ children }: { children: ReactNode }) => (
  <DropdownMenu.Item asChild className={ITEM}>
    {children}
  </DropdownMenu.Item>
);
