"use client";

import { isShipmentNumber, toLatinDigits } from "@dahab/shared";
import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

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

  return (
    <search className="max-lg:order-last max-lg:w-full lg:min-w-0 lg:max-w-96 lg:grow-9 lg:basis-52">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const text = String(new FormData(event.currentTarget).get("q")).trim();
          const number = toLatinDigits(text).replace(/[\s-]/g, "");
          if (isShipmentNumber(number)) router.push(`/shipments/${number}`);
          else router.push(text ? `/shipments?q=${encodeURIComponent(text)}` : "/shipments");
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
