"use client";

import { isShipmentNumber, toLatinDigits } from "@dahab/shared";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { api } from "@/lib/api";

/** حقل البحث الواحد في رأس كل شاشة. رقم الشحنة الكامل يفتحها، وغيره يفتح القائمة. يُفتح بمفتاح / */
export function ShipmentSearch() {
  const router = useRouter();
  const isInList = usePathname() === "/shipments";
  const searched = useSearchParams().get("q") ?? "";
  const value = isInList ? searched : "";
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      const typing = target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
      if (event.key !== "/" || typing) return;
      event.preventDefault();
      input.current?.focus();
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);

  /** رقمنا الكامل يفتح شحنته، إلا إذا كان رقماً قديماً أو وصلاً لغيرها أيضاً: تُعرض كلها */
  async function open(text: string, number: string) {
    const list = `/shipments?q=${encodeURIComponent(text)}`;
    if (!isShipmentNumber(number)) return router.push(text ? list : "/shipments");
    const found = await api<{ items: unknown[] }>(`/api/shipments?q=${number}`).catch(() => null);
    router.push(found && found.items.length > 1 ? list : `/shipments/${number}`);
  }

  return (
    <search className="max-lg:order-last max-lg:w-full lg:min-w-0 lg:max-w-96 lg:grow-9 lg:basis-52">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const text = String(new FormData(event.currentTarget).get("q")).trim();
          const number = toLatinDigits(text).replace(/[\s-]/g, "");
          void open(text, number);
        }}
        className="flex h-11 w-full items-center gap-2.5 rounded-control border border-white/30 bg-brand-deep px-3.5 text-on-brand-muted focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-gold"
      >
        <Search aria-hidden className="size-4.5 shrink-0" />
        <input
          key={value}
          ref={input}
          name="q"
          type="search"
          defaultValue={value}
          aria-label="البحث عن شحنة"
          placeholder="رقم شحنة، وصل، هاتف، أو اسم تاجر"
          className="h-full min-w-0 flex-1 bg-transparent text-white placeholder:text-on-brand-muted focus-visible:outline-none"
        />
        <kbd aria-hidden className="rounded-sm border px-1.5 font-sans text-xs max-lg:hidden">
          /
        </kbd>
      </form>
    </search>
  );
}
