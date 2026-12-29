"use client";

import clsx from "clsx";
import { ArrowDown, ArrowUp, CornerDownLeft, FileText, Search, Star, X } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { findScreens, type Screen, useScreens } from "@/lib/screens";
import { useShortcut } from "@/lib/shortcuts";
import { Dialog, StateNote } from "./ui";

/** «اذهب إلى شاشة»: تكتب كلمة فتفتحها. من القائمة، ومن صفحة «كل الأقسام»، وبـ Ctrl+K من أي مكان */
export function ScreenFinder({
  className,
  withShortcut = false,
  horizontal = false,
}: {
  className: string;
  /** واحد في كل الصفحة */
  withShortcut?: boolean;
  horizontal?: boolean;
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
          "flex h-11 w-full items-center gap-2 rounded-control border px-2.5",
          className,
        )}
      >
        <Search aria-hidden className="size-4.5 shrink-0" />
        <span
          className={clsx("min-w-0 flex-1 truncate text-start", !horizontal && "lg:folded:sr-only")}
        >
          اذهب إلى شاشة
        </span>
        <kbd
          aria-hidden
          dir="ltr"
          className={clsx(
            "rounded-md border border-current/25 px-1.5 py-0.5 font-sans text-xs max-lg:hidden",
            !horizontal && "folded:hidden",
          )}
        >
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
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const screens = useScreens();
  const storage = `staff-favorites:${useMe().id}`;
  const [saved, setSaved] = useState<string[]>(() => {
    try {
      const data: unknown = JSON.parse(localStorage.getItem(storage) ?? "[]");
      return Array.isArray(data) ? data.filter((item) => typeof item === "string") : [];
    } catch {
      return [];
    }
  });
  // لا تُفتح روابط من التخزين. ما سُحب من الدور يختفي من المفضلة أيضاً.
  const favorites = screens.filter(({ href }) => saved.includes(href));
  const found = text.trim()
    ? findScreens(screens, text)
    : [...favorites, ...screens.filter(({ href }) => !saved.includes(href))];
  const [warning, setWarning] = useState(false);
  const toggle = (active: Screen) => {
    const pinned = saved.includes(active.href);
    const next = pinned ? saved.filter((href) => href !== active.href) : [...saved, active.href];
    setSaved(next);
    if (!text.trim()) {
      const ordered = [true, false].flatMap((yes) =>
        screens.filter(({ href }) => next.includes(href) === yes),
      );
      const index = ordered.indexOf(active);
      setAt(index);
      requestAnimationFrame(() =>
        list.current?.children[index]?.scrollIntoView({ block: "nearest" }),
      );
    }
    try {
      localStorage.setItem(storage, JSON.stringify(next));
      setWarning(false);
    } catch {
      setWarning(true);
    }
    field.current?.focus();
  };
  const search = (value: string) => {
    setText(value);
    setAt(0);
    list.current?.scrollTo(0, 0);
  };
  const move = (to: number) => {
    const next = (to + found.length) % found.length;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (found.length === 0 || event.nativeEvent.isComposing) return;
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
        <div className="flex h-12 items-center gap-2.5 rounded-field border border-control-line bg-sand ps-3 focus-within:outline-2 focus-within:outline-link">
          <Search aria-hidden className="size-5 shrink-0 text-link" />
          <input
            ref={field}
            type="search"
            role="combobox"
            aria-expanded={found.length > 0}
            aria-controls={id}
            aria-activedescendant={found[at] && `${id}-${at}`}
            aria-label="اسم الشاشة"
            placeholder="اكتب كلمة، مثل: نقد أو راجع"
            autoComplete="off"
            value={text}
            onChange={(event) => search(event.target.value)}
            onKeyDown={onKeyDown}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-ellipsis placeholder:text-muted focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
          {text && (
            <button
              type="button"
              aria-label="امسح البحث"
              onClick={() => {
                search("");
                field.current?.focus();
              }}
              className="grid size-11 place-items-center rounded-field text-muted hover:bg-brand-tint"
            >
              <X aria-hidden className="size-4.5" />
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-3 text-xs text-muted">
          <span aria-live="polite">
            {text ? "نتائج البحث" : "الشاشات المتاحة"} ({formatNumber(found.length)})
          </span>
          <span aria-hidden className="flex items-center gap-1 max-sm:hidden pointer-coarse:hidden">
            <ArrowUp className="size-3.5" />
            <ArrowDown className="size-3.5" />
            للتنقّل
            <CornerDownLeft className="ms-3 size-3.5" />
            للفتح
          </span>
        </div>
        <div
          ref={list}
          id={id}
          role="listbox"
          aria-label="الشاشات"
          className="-mx-1 h-[min(26rem,46dvh)] overflow-y-auto overscroll-contain"
        >
          {found.map((screen, index) => (
            <div
              key={screen.href}
              role="presentation"
              className={clsx(
                "flex items-center rounded-control",
                index === at && "bg-brand-tint text-link",
              )}
            >
              <Link
                id={`${id}-${index}`}
                href={screen.href}
                role="option"
                aria-selected={index === at}
                tabIndex={-1}
                onMouseMove={() => setAt(index)}
                onClick={onClose}
                className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2.5"
              >
                <ScreenOption screen={screen} active={index === at} />
              </Link>
              <button
                type="button"
                tabIndex={index === at ? 0 : -1}
                onClick={() => toggle(screen)}
                title={saved.includes(screen.href) ? "أزل من المفضلة" : "أضف إلى المفضلة"}
                aria-label={
                  saved.includes(screen.href)
                    ? `أزل «${screen.label}» من المفضلة`
                    : `أضف «${screen.label}» إلى المفضلة`
                }
                className="grid size-11 shrink-0 place-items-center rounded-field text-muted hover:bg-sand hover:text-link"
              >
                <Star
                  aria-hidden
                  className={clsx("size-5", saved.includes(screen.href) && "fill-gold text-ink")}
                />
              </button>
            </div>
          ))}
          {found.length === 0 && (
            <StateNote
              icon={Search}
              title="لا شاشة بهذا الاسم عندك"
              detail="جرّب كلمة أخرى. وما ليس من صلاحيتك لا يظهر هنا."
            />
          )}
        </div>
        {warning && <p role="status">تعذّر حفظ المفضلة على هذا الجهاز.</p>}
      </div>
    </Dialog>
  );
}

function ScreenOption({ screen, active }: { screen: Screen; active: boolean }) {
  const { label, icon: Icon = FileText, section, about } = screen;
  return (
    <>
      <span
        className={clsx(
          "grid size-9 shrink-0 place-items-center rounded-field",
          active ? "bg-panel text-link" : "bg-sand text-muted",
        )}
      >
        <Icon aria-hidden className="size-4.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <b className="font-semibold">{label}</b>
          {section && <span className="text-xs text-muted">{section}</span>}
        </span>
        {about && <span className="block truncate text-xs text-muted">{about}</span>}
      </span>
    </>
  );
}
