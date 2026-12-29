"use client";

import clsx from "clsx";
import { Search } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { findScreens, useScreens } from "@/lib/screens";
import { useShortcut } from "@/lib/shortcuts";
import { Dialog, StateNote } from "./ui";

/** «اذهب إلى شاشة»: تكتب كلمة فتفتحها. من القائمة، ومن صفحة «كل الأقسام»، وبـ Ctrl+K من أي مكان */
export function ScreenFinder({
  className,
  withShortcut = false,
}: {
  className: string;
  /** واحد في كل الصفحة */
  withShortcut?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // KeyK مكان الحرف، واللوحة العربية تكتب فيه غيره
  useShortcut(withShortcut ? ["k", "KeyK"] : [], () => setOpen(true), { withCtrl: true });
  return (
    <>
      <button
        type="button"
        title="اذهب إلى شاشة"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={clsx(
          "flex h-11 w-full items-center gap-2.5 rounded-control border px-3",
          className,
        )}
      >
        <Search aria-hidden className="size-4.5 shrink-0" />
        <span className="flex-1 text-start folded:sr-only">اذهب إلى شاشة</span>
        <kbd aria-hidden dir="ltr" className="font-sans text-xs max-lg:hidden folded:hidden">
          Ctrl K
        </kbd>
      </button>
      {open && <Finder onClose={() => setOpen(false)} />}
    </>
  );
}

function Finder({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const found = findScreens(useScreens(), text);
  const move = (to: number) => {
    const next = (to + found.length) % found.length;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (found.length === 0) return;
    if (event.key === "ArrowDown") move(at + 1);
    else if (event.key === "ArrowUp") move(at - 1);
    // ضغطة على الرابط نفسه، فيُسأل عما لم يُحفظ كأي رابط
    else if (event.key === "Enter") list.current?.querySelectorAll("a")[at]?.click();
    else return;
    event.preventDefault();
  };
  return (
    <Dialog title="اذهب إلى شاشة" onClose={onClose}>
      <div className="grid gap-3">
        <input
          type="search"
          role="combobox"
          aria-expanded={found.length > 0}
          aria-controls={id}
          aria-activedescendant={found[at] && `${id}-${at}`}
          aria-label="اسم الشاشة"
          placeholder="اكتب كلمة، مثل: نقد أو راجع"
          autoComplete="off"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setAt(0);
          }}
          onKeyDown={onKeyDown}
          className="h-12 w-full rounded-field border-[1.5px] border-control-line bg-panel px-3.5 text-base placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
        />
        <div
          ref={list}
          id={id}
          role="listbox"
          aria-label="الشاشات"
          className="-mx-2 h-[min(26rem,50dvh)] overflow-y-auto"
        >
          {found.map(({ href, label, section, about }, index) => (
            <Link
              key={href}
              id={`${id}-${index}`}
              href={href}
              role="option"
              aria-selected={index === at}
              tabIndex={-1}
              onMouseMove={() => setAt(index)}
              onClick={onClose}
              className={clsx(
                "block rounded-control px-3.5 py-2.5",
                index === at && "bg-brand-tint",
              )}
            >
              <span className="flex items-baseline justify-between gap-3">
                <b className="font-semibold">{label}</b>
                {section && <span className="shrink-0 text-xs text-muted">{section}</span>}
              </span>
              {about && <span className="block truncate text-xs text-muted">{about}</span>}
            </Link>
          ))}
          {found.length === 0 && (
            <StateNote
              icon={Search}
              title="لا شاشة بهذا الاسم عندك"
              detail="جرّب كلمة أخرى. وما ليس من صلاحيتك لا يظهر هنا."
            />
          )}
        </div>
      </div>
    </Dialog>
  );
}
