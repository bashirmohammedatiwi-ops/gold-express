"use client";

import clsx from "clsx";
import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { isInSection, type Section, sectionsOf } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { AccountBar } from "./account-bar";

/** ما يتسع له أسفل الهاتف، وبعده «المزيد» */
const SHOWN = 4;

/** تنقل الهاتف: الأقسام الأولى تحت الإبهام، والبقية والحساب في «المزيد» */
export function PhoneTabs() {
  const pathname = usePathname();
  const sections = sectionsOf(useMe());
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const rest = sections.slice(SHOWN);
  return (
    <div className="sticky bottom-0 z-30 print:hidden lg:hidden">
      {open && (
        <div className="max-h-[70dvh] overflow-y-auto bg-side on-blue px-3.5 pt-3">
          {rest.length > 0 && (
            <nav aria-label="بقية الأقسام" className="grid gap-1 pb-3">
              {rest.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  onClick={close}
                  className="flex h-12 items-center gap-3 rounded-control px-3 font-semibold hover:bg-white/10"
                >
                  <Icon aria-hidden className="size-5" />
                  {label}
                </Link>
              ))}
            </nav>
          )}
          <AccountBar onOpen={close} />
        </div>
      )}
      <nav aria-label="الأقسام" className="flex border-t border-line bg-panel">
        {sections.slice(0, SHOWN).map((section) => (
          <PhoneTab
            key={section.href}
            section={section}
            active={!open && isInSection(pathname, section)}
            onOpen={close}
          />
        ))}
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className={clsx(TAB, open || rest.some((s) => isInSection(pathname, s)) ? ON : OFF)}
        >
          {open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
          المزيد
        </button>
      </nav>
    </div>
  );
}

const TAB =
  "relative flex min-h-15 flex-1 flex-col items-center justify-center gap-1 px-1 text-xs font-semibold";
const ON =
  "text-link after:absolute after:-bottom-0.5 after:size-1.5 after:rotate-45 after:bg-gold";
const OFF = "text-muted";

function PhoneTab({
  section: { href, label, short = label, icon: Icon },
  active,
  onOpen,
}: {
  section: Section;
  active: boolean;
  onOpen: () => void;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={onOpen}
      className={clsx(TAB, active ? ON : OFF)}
    >
      <Icon aria-hidden className="size-5" />
      {short}
    </Link>
  );
}
