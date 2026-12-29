"use client";

import { can, isShipmentNumber, toLatinDigits } from "@dahab/shared";
import { useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FocusEvent, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useSearchText } from "@/lib/filters";
import { shipmentsQuery, useMe } from "@/lib/queries";
import { useShortcut } from "@/lib/shortcuts";
import { listHref } from "./list-filters";
import { SearchResults } from "./search-results";
import { resolveSentence } from "./sentence-reader";

/** أقل منها يطابق نصف الشحنات */
const ENOUGH = 3;

/**
 * حقل البحث الواحد في رأس كل شاشة. تظهر أول النتائج تحته أثناء الكتابة.
 * Enter: رقم الشحنة الكامل يفتحها، وغيره يفتح القائمة بما فُهم من الجملة. يُفتح بمفتاح /
 */
export function ShipmentSearch() {
  const me = useMe();
  return can(me, "shipments.read") ? <SearchField /> : null;
}
function SearchField() {
  const router = useRouter();
  const me = useMe();
  const client = useQueryClient();
  const attempt = useRef(0);
  const pathname = usePathname();
  const isInList = pathname === "/shipments";
  const searched = useSearchParams().get("q") ?? "";
  const value = isInList ? searched : "";
  const input = useRef<HTMLInputElement>(null);
  const typed = useSearchText();
  const [isOpen, setOpen] = useState(false);
  /** على الهاتف سطر كامل فوق العمل. فهو أيقونة حتى يُطلب، إلا في الرئيسية والشحنات */
  const isKept = isInList || pathname === "/";
  const [isAsked, setAsked] = useState(false);
  const leave = ({ currentTarget, relatedTarget }: FocusEvent<HTMLElement>) => {
    if (currentTarget.contains(relatedTarget)) return;
    attempt.current++;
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
    const current = ++attempt.current;
    if (!text) return router.push("/shipments");
    const active = () => input.current && current === attempt.current;
    if (!isShipmentNumber(number)) {
      const filters = await resolveSentence(client, me, text);
      if (active()) router.push(listHref(filters));
      return;
    }
    // نستعمل نتيجة المعاينة الحديثة أو ننتظر طلبها الجاري بدل إرسال طلب ثانٍ.
    const found = await client
      .fetchInfiniteQuery({
        ...shipmentsQuery({ q: text }),
        staleTime: 3000,
        retry: false,
        pages: 1,
      })
      .catch(() => null);
    if (!active()) return;
    const items = found?.pages[0]?.items ?? [];
    // قد يكون الرقم المكتوب وصل تاجر أو رقماً قديماً؛ افتح شحنة النتيجة نفسها.
    router.push(
      items.length > 1 ? listHref({ q: text }) : `/shipments/${items[0]?.number ?? number}`,
    );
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
        onKeyDown={({ key }) => {
          if (key === "Escape") {
            attempt.current++;
            setOpen(false);
          }
        }}
        className={clsx(
          "min-w-0 max-lg:order-last max-lg:grow lg:relative lg:max-w-96 lg:grow lg:basis-36",
          isKept || isAsked ? "max-lg:basis-full" : "max-lg:hidden",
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
              attempt.current++;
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
