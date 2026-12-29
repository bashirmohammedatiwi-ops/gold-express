"use client";

import clsx from "clsx";
import { ArrowDown, ArrowUp, CornerDownLeft, FileText, Search, Star, X } from "lucide-react";
import Link from "next/link";
import { type KeyboardEvent, memo, useCallback, useId, useMemo, useRef, useState } from "react";
import { formatNumber } from "@/lib/format";
import { findScreens, type Screen, useScreens } from "@/lib/screens";
import { useShortcut } from "@/lib/shortcuts";
import { favoritesOf, useFavorites } from "./staff-favorites";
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
  const [selected, select] = useState<string>();
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const screens = useScreens();
  const { saved, save } = useFavorites();
  const [organize, setOrganize] = useState(false);
  const favorites = useMemo(() => favoritesOf(screens, saved), [screens, saved]);
  const arranging = organize && !text.trim() && favorites.length > 0;
  const found = useMemo(() => {
    if (text.trim()) return findScreens(screens, text);
    if (arranging) return favorites;
    const pins = new Set(saved);
    return [...favorites, ...screens.filter((s) => !pins.has(s.href))];
  }, [screens, saved, favorites, text, arranging]);
  const at = Math.max(
    0,
    found.findIndex((screen) => screen.href === selected),
  );
  const [warning, setWarning] = useState(false);
  const [notice, setNotice] = useState("");
  const change = useCallback(
    (screen: Screen, direction: -1 | 0 | 1) => {
      const pinned = saved.includes(screen.href);
      const next = [...saved];
      let active = screen;
      let feedback = "";
      if (direction) {
        const position = favorites.indexOf(screen) + direction;
        const adjacent = favorites[position];
        if (!adjacent) return;
        // لا يتبدل موضع شاشة مخفية أثناء التغطية أو بعد تغيير الصلاحيات
        next[saved.indexOf(screen.href)] = adjacent.href;
        next[saved.indexOf(adjacent.href)] = screen.href;
        feedback = `${screen.label} · الترتيب ${formatNumber(position + 1)}`;
      } else if (pinned) {
        next.splice(saved.indexOf(screen.href), 1);
        if (arranging) {
          const i = favorites.indexOf(screen);
          active = favorites[i + 1] ?? favorites[i - 1] ?? screen;
        }
        feedback = `أُزيلت ${screen.label} من المفضلة`;
      } else {
        next.push(screen.href);
        feedback = `أُضيفت ${screen.label} إلى المفضلة`;
      }
      try {
        save(next);
      } catch {
        setWarning(true);
        return;
      }
      setWarning(false);
      setNotice(feedback);
      if (arranging && favorites.length === 1 && !direction) setOrganize(false);
      select(active.href);
      field.current?.focus({ preventScroll: true });
      requestAnimationFrame(() =>
        list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }),
      );
    },
    [saved, save, arranging, favorites],
  );
  const search = (value: string) => {
    setText(value);
    setOrganize(false);
    setNotice("");
    select(undefined);
    list.current?.scrollTo(0, 0);
  };
  const move = (to: number) => {
    const next = (to + found.length) % found.length;
    select(found[next]?.href);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (found.length === 0 || event.nativeEvent.isComposing) return;
    const active = found[at];
    if (!active) return;
    if (event.altKey && event.code === "KeyP") {
      if (!event.repeat) change(active, 0);
    } else if (arranging && event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown"))
      change(active, event.key === "ArrowUp" ? -1 : 1);
    else if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    else if (event.key === "ArrowDown") move(at + 1);
    else if (event.key === "ArrowUp") move(at - 1);
    // ضغطة على الرابط نفسه، فيُسأل عما لم يُحفظ كأي رابط
    else if (event.key === "Enter") list.current?.children[at]?.querySelector("a")?.click();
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
            aria-keyshortcuts={arranging ? "Alt+P Alt+ArrowUp Alt+ArrowDown" : "Alt+P"}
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
            {text.trim() ? "نتائج البحث" : arranging ? "المفضلة" : "الشاشات المتاحة"} (
            {formatNumber(found.length)})
          </span>
          {favorites.length > 0 && !text.trim() && (
            <button
              type="button"
              className="min-h-11 rounded-control bg-brand-tint px-3 font-semibold text-link"
              aria-pressed={arranging}
              onClick={() => {
                search("");
                setOrganize(!arranging);
                field.current?.focus();
              }}
            >
              {arranging ? "عرض كل الشاشات" : "ترتيب المفضلة"}
            </button>
          )}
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
          className={clsx(
            "-mx-1 max-h-[min(26rem,46dvh)] overflow-y-auto overscroll-contain",
            !arranging && "h-[min(26rem,46dvh)]",
          )}
        >
          {found.map((screen, index) => (
            <Result
              key={screen.href}
              id={id}
              screen={screen}
              index={index}
              active={index === at}
              last={index === found.length - 1}
              arranging={arranging}
              pinned={saved.includes(screen.href)}
              select={select}
              change={change}
              onClose={onClose}
            />
          ))}
          {found.length === 0 && (
            <StateNote
              icon={Search}
              title="لا شاشة بهذا الاسم عندك"
              detail="جرّب كلمة أخرى. وما ليس من صلاحيتك لا يظهر هنا."
            />
          )}
        </div>
        <span role="status" className="sr-only">
          {notice}
        </span>
        <p className="text-xs text-muted max-sm:hidden pointer-coarse:hidden">
          {arranging
            ? "استخدم Alt مع السهمين لتغيير ترتيب الشاشة المحددة"
            : "Alt + P لإضافة الشاشة إلى المفضلة أو إزالتها"}
        </p>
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

const Result = memo(function Result({
  screen,
  id,
  index,
  active,
  last,
  arranging,
  pinned,
  select,
  change,
  onClose,
}: {
  screen: Screen;
  id: string;
  index: number;
  active: boolean;
  last: boolean;
  arranging: boolean;
  pinned: boolean;
  select: (s: string) => void;
  change: (s: Screen, direction: -1 | 0 | 1) => void;
  onClose: () => void;
}) {
  return (
    <div
      role="presentation"
      className={clsx("flex items-center rounded-control", active && "bg-brand-tint text-link")}
    >
      <Link
        id={`${id}-${index}`}
        href={screen.href}
        prefetch={false}
        role="option"
        aria-selected={active}
        tabIndex={-1}
        onMouseMove={() => select(screen.href)}
        onClick={onClose}
        className="flex min-w-0 flex-1 items-center gap-3 px-2.5 py-2.5"
      >
        <ScreenOption screen={screen} active={active} />
      </Link>
      {arranging && (
        <div className="flex">
          {([-1, 1] as const).map((step) => {
            const Icon = step < 0 ? ArrowUp : ArrowDown;
            return (
              <button
                type="button"
                key={step}
                className="grid size-11 shrink-0 place-items-center rounded-control text-link hover:bg-sand disabled:opacity-30"
                tabIndex={active ? 0 : -1}
                aria-label={step < 0 ? `قدّم «${screen.label}»` : `أخّر «${screen.label}»`}
                disabled={step < 0 ? index === 0 : last}
                onClick={() => change(screen, step)}
              >
                <Icon aria-hidden className="size-4" />
              </button>
            );
          })}
        </div>
      )}
      <button
        type="button"
        tabIndex={active ? 0 : -1}
        onClick={() => change(screen, 0)}
        title={pinned ? "أزل من المفضلة" : "أضف إلى المفضلة"}
        aria-label={
          pinned ? `أزل «${screen.label}» من المفضلة` : `أضف «${screen.label}» إلى المفضلة`
        }
        className="grid size-11 shrink-0 place-items-center rounded-field text-muted hover:bg-sand hover:text-link"
      >
        <Star aria-hidden className={clsx("size-5", pinned && "fill-gold text-ink")} />
      </button>
    </div>
  );
});
