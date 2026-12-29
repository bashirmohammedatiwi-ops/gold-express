"use client";

import { simplify } from "@dahab/shared";
import clsx from "clsx";
import { ArrowUpLeft, type LucideIcon, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { Dialog } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { SAVE_SHORTCUTS, useShortcut } from "@/lib/shortcuts";

export const PORTAL_SHORTCUTS = [
  { keys: ["Ctrl", "K"], does: "افتح قسماً باسمه" },
  ...SAVE_SHORTCUTS,
] as const;

interface Destination {
  href: string;
  label: string;
  icon: LucideIcon;
  short?: string;
}

interface Directory {
  sections: readonly Destination[];
  waiting: Partial<Record<string, number>>;
}

interface PortalIdentity extends Directory {
  name: string;
  label: string;
  icon: LucideIcon;
}

/** هوية الحساب تبقى ظاهرة على الهاتف أيضاً، خصوصاً لمن يفتح طلبات عدة تجار. */
export function PortalBar({ name, label, icon: Icon, ...directory }: PortalIdentity) {
  const [open, setOpen] = useState(false);
  const home = usePathname() === "/";
  useShortcut(
    ["k", "KeyK"],
    () => {
      if (!document.querySelector('[role="dialog"]')) setOpen(true);
    },
    { withCtrl: true },
  );
  return (
    <div className="on-blue flex items-center justify-between gap-3 border-b border-white/10 bg-side px-4 py-1.5 print:hidden lg:px-6.5">
      <Link
        href="/"
        title={name}
        aria-label={`الرئيسية، ${name}`}
        className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-control"
      >
        <Icon aria-hidden className="size-5 shrink-0 text-gold" />
        <span className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-2.5">
          <span className="text-sm font-semibold sm:shrink-0">{label}</span>
          {!home && (
            <span className="truncate text-xs text-on-brand-muted sm:border-s sm:border-white/25 sm:ps-2.5 sm:text-sm">
              {name}
            </span>
          )}
        </span>
      </Link>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="flex min-h-11 shrink-0 items-center gap-2 rounded-control px-2.5 text-sm hover:bg-white/10 sm:min-w-48 sm:border sm:border-white/15 sm:bg-white/5"
      >
        <Search aria-hidden className="size-4.5" />
        ابحث عن قسم
        <kbd
          dir="ltr"
          aria-hidden
          className="ms-auto rounded border border-white/25 px-1.5 font-sans text-xs text-on-brand-muted max-lg:hidden"
        >
          Ctrl K
        </kbd>
      </button>
      {open && <DirectoryDialog {...directory} name={name} close={() => setOpen(false)} />}
    </div>
  );
}

const plain = (text: string) => simplify(text.replaceAll(/[ً-ْ]/g, "")).trim().toLowerCase();

/** لا نسأل السيرفر عن قسم آخر، فالخيارات هي نفسها التي تسمح بها قائمته. */
function DirectoryDialog({
  name,
  sections,
  waiting,
  close,
}: Directory & { name: string; close: () => void }) {
  const [text, setText] = useState("");
  const list = useRef<HTMLElement>(null);
  const words = plain(text).split(/\s+/);
  const found = sections.filter(({ label, short }) =>
    words.every((word) => plain(`${label} ${short ?? ""}`).includes(word)),
  );
  return (
    <Dialog title="ابحث عن قسم" description={name} onClose={close}>
      <div className="grid gap-3">
        <input
          type="search"
          aria-label="اسم القسم"
          placeholder="اكتب اسم القسم"
          autoComplete="off"
          className="min-h-12 w-full rounded-field border border-control-line bg-field px-3.5 text-base placeholder:text-muted"
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            const first = list.current?.querySelector("a");
            if (!first || event.nativeEvent.isComposing) return;
            if (event.key === "Enter") first.click();
            else if (event.key === "ArrowDown") first.focus();
            else return;
            event.preventDefault();
          }}
        />
        <nav
          ref={list}
          aria-label="نتائج البحث عن قسم"
          className="grid max-h-[45dvh] gap-1 overflow-y-auto p-1"
        >
          {found.map((section) => (
            <DestinationLink
              key={section.href}
              section={section}
              count={waiting[section.href] ?? 0}
              close={close}
            />
          ))}
          {!found.length && (
            <p role="status" className="py-4 text-center text-muted">
              لا يوجد قسم بهذا الاسم. جرّب كلمة أخرى.
            </p>
          )}
        </nav>
      </div>
    </Dialog>
  );
}

function DestinationLink({
  section: { href, label, icon: Icon },
  count,
  close,
}: {
  section: Destination;
  count: number;
  close: () => void;
}) {
  const here = usePathname() === href;
  return (
    <Link
      href={href}
      onClick={close}
      aria-current={here ? "page" : undefined}
      className={clsx(
        "flex min-h-13 items-center gap-3 rounded-control px-3 hover:bg-sand",
        here && "bg-brand-tint font-bold text-link",
      )}
    >
      <Icon aria-hidden className="size-5 shrink-0 text-link" />
      <span className="flex-1">{label}</span>
      {count > 0 && (
        <span className="rounded-pill bg-gold px-2 text-sm font-bold text-on-gold">
          <span className="sr-only">بانتظارك </span>
          {formatNumber(count)}
        </span>
      )}
      <ArrowUpLeft aria-hidden className="size-4 text-muted" />
    </Link>
  );
}
