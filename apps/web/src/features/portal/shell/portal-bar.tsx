"use client";

import { simplify } from "@dahab/shared";
import clsx from "clsx";
import { ArrowUpLeft, type LucideIcon, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type KeyboardEvent, useRef, useState } from "react";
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
  job: string;
  name: string;
  label: string;
  icon: LucideIcon;
}

/** هوية الحساب تبقى ظاهرة على الهاتف أيضاً، خصوصاً لمن يفتح طلبات عدة تجار. */
export function PortalBar({ name, label, job, icon: Icon, ...directory }: PortalIdentity) {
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
    <div className="on-blue flex items-center justify-between gap-2 border-b border-white/10 bg-side px-4 py-1.5 print:hidden lg:px-6.5">
      <Link
        href="/"
        title={`${name} · ${job}`}
        aria-label={`الرئيسية، ${name}`}
        className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-control"
      >
        <Icon aria-hidden className="size-5 shrink-0 text-gold" />
        <span className="flex min-w-0 flex-col sm:flex-row sm:items-center sm:gap-2.5">
          <span className="text-sm font-semibold sm:shrink-0">{label}</span>
          <span className="hidden shrink-0 rounded-pill bg-white/10 px-2 py-0.5 text-xs sm:block">
            {job}
          </span>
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
        aria-keyshortcuts="Control+k Meta+k"
        onClick={() => setOpen(true)}
        className="flex min-h-11 shrink-0 items-center gap-2 rounded-control border border-white/15 bg-white/5 px-2.5 text-sm hover:bg-white/10 sm:min-w-52"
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

/** كلمات عمل يستعملها الفريق للبحث عن أقسامه. تُطابق فقط ما أذن به الحساب. */
const KEYWORDS: Record<string, string> = {
  "/orders": "تتبع ملصقات طباعة",
  "/report": "تقارير إحصائيات نتائج",
  "/goods": "منتجات سلع",
  "/customers": "عملاء عناوين",
  "/prices": "تكلفة أجرة أجور",
  "/orders/new": "إضافة إنشاء",
  "/uploads": "رفع ملف استيراد إكسل اكسيل",
  "/handover": "تسليم استلام تجهيز",
  "/returns": "إرجاع مرتجعات",
  "/notices": "إشعارات رسائل",
  "/money": "رصيد دفعات مستحقات كشف",
  "/partner": "متاجر عمولات",
  "/team": "صلاحيات موظفون",
  "/help": "دعم مشكلة تذاكر",
  "/link": "مفتاح API",
  "/receive": "استلم مسح باركود",
  "/shipments": "تسليم تأجيل إرجاع تتبع",
  "/reconciliation": "فروقات تسوية كشف",
  "/account": "رصيد تسوية مستحقات",
  "/users": "موظفون صلاحيات",
};

function destinations(sections: readonly Destination[], text: string) {
  const query = plain(text);
  if (!query) return sections;
  const words = query.split(/\s+/);
  const rank = ({ label, short, href }: Destination) => {
    const title = plain(label);
    const all = plain(`${label} ${short ?? ""} ${KEYWORDS[href] ?? ""}`);
    if (title === query) return 0;
    if (title.includes(query)) return 1;
    return words.every((word) => all.includes(word)) ? 2 : 3;
  };
  return sections.filter((item) => rank(item) < 3).toSorted((a, b) => rank(a) - rank(b));
}

/** لا نسأل السيرفر عن قسم آخر، فالخيارات هي نفسها التي تسمح بها قائمته. */
function DirectoryDialog({
  name,
  sections,
  waiting,
  close,
}: Directory & { name: string; close: () => void }) {
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const list = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const due = sections.filter(({ href }) => (waiting[href] ?? 0) > 0);
  const found = destinations(pending ? due : sections, text);
  const move = (event: KeyboardEvent, index: number) => {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    const links = list.current?.querySelectorAll("a");
    if (!links?.length) return;
    const last = links.length - 1;
    if (index === -1 && event.key === "Enter") links[0]?.click();
    else if (event.key === "ArrowDown") (links[index + 1] ?? search.current)?.focus();
    else if (event.key === "ArrowUp")
      (links[index === -1 ? last : index - 1] ?? search.current)?.focus();
    else if (index !== -1 && event.key === "Home") links[0]?.focus();
    else if (index !== -1 && event.key === "End") links[last]?.focus();
    else return;
    event.preventDefault();
  };
  return (
    <Dialog title="ابحث عن قسم" description={name} onClose={close}>
      <div className="grid gap-3">
        <input
          ref={search}
          type="search"
          aria-label="اسم القسم"
          placeholder="اكتب اسم القسم أو ما تريد فعله"
          autoComplete="off"
          className="min-h-12 min-w-0 w-full rounded-field border border-control-line bg-field px-3.5 text-base placeholder:text-muted"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            list.current?.scrollTo(0, 0);
          }}
          onKeyDown={(event) => move(event, -1)}
        />
        <DirectoryStatus
          count={found.length}
          due={due.length}
          pending={pending}
          toggle={() => {
            setPending(!pending);
            list.current?.scrollTo(0, 0);
          }}
        />
        <nav
          ref={list}
          aria-label="نتائج البحث عن قسم"
          className="grid max-h-[45dvh] gap-1 overflow-y-auto p-1"
        >
          {found.map((section, index) => (
            <DestinationLink
              key={section.href}
              section={section}
              onKeyDown={(event) => move(event, index)}
              count={waiting[section.href] ?? 0}
              close={close}
            />
          ))}
          {!found.length && (
            <p role="status" className="py-4 text-center text-muted">
              {pending
                ? "لا توجد نتيجة في الأقسام التي تنتظرك. ألغِ التصفية لتبحث في كل الأقسام."
                : "لا يوجد قسم بهذا الاسم. جرّب كلمة أخرى."}
            </p>
          )}
        </nav>
        <p className="hidden border-t border-line pt-3 text-xs text-muted lg:block">
          تنقّل بالأسهم، واضغط <kbd dir="ltr">Enter</kbd> للفتح أو <kbd dir="ltr">Esc</kbd> للرجوع.
        </p>
      </div>
    </Dialog>
  );
}

function DirectoryStatus({
  count,
  due,
  pending,
  toggle,
}: {
  count: number;
  due: number;
  pending: boolean;
  toggle: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <span role="status" className="text-muted">
        النتائج <b className="tabular-nums text-ink">{formatNumber(count)}</b>
      </span>
      {(due > 0 || pending) && (
        <button
          type="button"
          aria-pressed={pending}
          onClick={toggle}
          className={clsx(
            "min-h-11 rounded-control px-3 font-semibold",
            pending ? "bg-brand text-white" : "bg-gold-wash text-gold-text",
          )}
        >
          بانتظارك فقط · {formatNumber(due)}
        </button>
      )}
    </div>
  );
}

function DestinationLink({
  section: { href, label, icon: Icon },
  count,
  close,
  onKeyDown,
}: {
  section: Destination;
  onKeyDown: (event: KeyboardEvent) => void;
  count: number;
  close: () => void;
}) {
  const here = usePathname() === href;
  return (
    <Link
      href={href}
      onClick={close}
      onKeyDown={onKeyDown}
      aria-current={here ? "page" : undefined}
      className={clsx(
        "flex min-h-13 items-center gap-3 rounded-control px-3 hover:bg-sand focus-visible:bg-brand-tint",
        here && "bg-brand-tint font-bold text-link",
      )}
    >
      <Icon aria-hidden className="size-5 shrink-0 text-link" />
      <span className="flex-1">{label}</span>
      {here && <span className="text-xs font-normal text-muted">أنت هنا</span>}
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
