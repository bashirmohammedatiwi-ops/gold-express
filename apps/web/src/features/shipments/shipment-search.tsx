"use client";

import { isShipmentNumber, type ShipmentList, toLatinDigits } from "@dahab/shared";
import clsx from "clsx";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FocusEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { api } from "@/lib/api";
import { useSearchText } from "@/lib/filters";
import { useShortcut } from "@/lib/shortcuts";
import { listHref } from "./list-filters";
import { SearchResults } from "./search-results";
import { useSentenceReader } from "./sentence-reader";

/** أقل منها يطابق نصف الشحنات */
const ENOUGH = 3;

/**
 * حقل البحث الواحد في رأس كل شاشة. تظهر أول النتائج تحته أثناء الكتابة.
 * Enter: رقم الشحنة الكامل يفتحها، وغيره يفتح القائمة بما فُهم من الجملة. يُفتح بمفتاح /
 */
export function ShipmentSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const isInList = pathname === "/shipments";
  const searched = useSearchParams().get("q") ?? "";
  const value = isInList ? searched : "";
  const input = useRef<HTMLInputElement>(null);
  const typed = useSearchText();
  const read = useSentenceReader();
  const [isOpen, setOpen] = useState(false);
  /** على الهاتف سطر كامل فوق العمل. فهو أيقونة حتى يُطلب، إلا في الرئيسية والشحنات */
  const isKept = isInList || pathname === "/";
  const [isAsked, setAsked] = useState(false);
  const leave = ({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>) => {
    if (currentTarget.contains(relatedTarget)) return;
    setOpen(false);
    if (!input.current?.value) setAsked(false);
  };

  const ask = () => {
    // لوحة الهاتف لا تُفتح إلا في الضغطة نفسها، فلا ننتظر الرسم التالي
    flushSync(() => setAsked(true));
    input.current?.focus();
  };
  useShortcut(["/", "Slash"], ask);

  /** رقمنا الكامل يفتح شحنته، إلا إذا كان رقماً قديماً أو وصلاً لغيرها أيضاً: تُعرض كلها */
  async function open(text: string, number: string) {
    const list = listHref({ q: text });
    if (!isShipmentNumber(number)) return router.push(text ? listHref(read(text)) : "/shipments");
    const found = await api<ShipmentList>(`/shipments?q=${number}`).catch(() => null);
    router.push(found && found.items.length > 1 ? list : `/shipments/${number}`);
  }

  return (
    <>
      {!isKept && !isAsked && (
        <button
          type="button"
          aria-label="ابحث عن شحنة"
          onClick={ask}
          className="grid size-11 place-items-center rounded-control bg-white/15 hover:bg-white/25 lg:hidden"
        >
          <Search aria-hidden className="size-5" />
        </button>
      )}
      <search
        onBlur={leave}
        onKeyDown={({ key }) => key === "Escape" && setOpen(false)}
        className={clsx(
          "min-w-0 max-lg:order-last max-lg:grow lg:relative lg:max-w-96 lg:grow lg:basis-36",
          isKept ? "max-lg:basis-40" : isAsked ? "max-lg:basis-full" : "max-lg:hidden",
        )}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setOpen(false);
            const text = String(new FormData(event.currentTarget).get("q")).trim();
            const number = toLatinDigits(text).replace(/[\s-]/g, "");
            void open(text, number);
          }}
          className="flex h-11 w-full items-center gap-2.5 rounded-control border border-white/30 bg-white px-3.5 text-brand-deep focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-gold"
        >
          <Search aria-hidden className="size-4.5 shrink-0" />
          <input
            key={value}
            ref={input}
            name="q"
            type="search"
            defaultValue={value}
            autoComplete="off"
            onFocus={() => setOpen(true)}
            onChange={(event) => {
              typed.setText(event.target.value);
              setOpen(true);
            }}
            aria-label="البحث عن شحنة"
            placeholder="رقم، هاتف، تاجر، أو: راجعة البصرة منذ 3 أيام"
            className="h-full min-w-0 flex-1 bg-transparent text-ellipsis text-brand-deep scheme-light placeholder:text-brand-deep/70 focus-visible:outline-none"
          />
          <kbd
            aria-hidden
            className="rounded-md border border-brand-deep/15 bg-brand-deep/5 px-1.5 font-sans text-xs max-lg:hidden"
          >
            /
          </kbd>
        </form>
        {isOpen && typed.settled.length >= ENOUGH && <SearchResults text={typed.settled} />}
      </search>
    </>
  );
}
