"use client";

import { isShipmentNumber, toLatinDigits } from "@dahab/shared";
import clsx from "clsx";
import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** حقل البحث الواحد. رقم الشحنة الكامل يفتحها مباشرة، وغيره يفتح القائمة. يُفتح بمفتاح / */
export function ShipmentSearch({
  onBrand = false,
  value = "",
}: {
  onBrand?: boolean;
  value?: string;
}) {
  const router = useRouter();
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
    <search className="max-sm:w-full">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const text = String(new FormData(event.currentTarget).get("q")).trim();
          const number = toLatinDigits(text).replace(/[\s-]/g, "");
          if (isShipmentNumber(number)) router.push(`/shipments/${number}`);
          else router.push(text ? `/shipments?q=${encodeURIComponent(text)}` : "/shipments");
        }}
        className={clsx(
          "flex h-11 w-full items-center gap-2.5 rounded-control border px-3.5 focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-[var(--focus-ring,var(--color-link))] sm:w-96",
          onBrand
            ? "border-white/30 bg-brand-deep text-on-brand-muted"
            : "border-control-line bg-panel text-muted",
        )}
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
          className={clsx(
            "h-full min-w-0 flex-1 bg-transparent placeholder:text-current focus-visible:outline-none",
            onBrand ? "text-white" : "text-ink",
          )}
        />
        <kbd aria-hidden className="rounded-sm border border-current px-1.5 font-sans text-xs">
          /
        </kbd>
      </form>
    </search>
  );
}
