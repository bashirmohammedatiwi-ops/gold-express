"use client";

import clsx from "clsx";
import { ListCollapse, PanelRight, PanelTop } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useMe } from "@/lib/queries";
import { PhoneTabs } from "./phone-tabs";
import { SideMenu } from "./side-menu";
import { StaffFavorites } from "./staff-favorites";
import { TopMenu } from "./top-menu";

/** يشترك موظفو الفرع في الجهاز، واختيار أحدهم لا يغيّر ترتيب الآخر */
export function StaffNavigation({ children }: { children: ReactNode }) {
  const { id } = useMe();
  return (
    <Navigation key={id} setting={`staff-navigation:${id}`}>
      {children}
    </Navigation>
  );
}

function Navigation({ setting, children }: { setting: string; children: ReactNode }) {
  const inMenu = usePathname() === "/menu";
  const [top, change] = usePreference(setting, "top", "side");
  const [compact, toggle] = usePreference(`${setting}:density`, "compact", "normal");
  const switching = useRef(false);
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!switching.current) return;
    switching.current = false;
    const links = shell.current?.querySelectorAll<HTMLElement>(
      `[data-navigation="${top ? "top" : "side"}"] nav[aria-label="الأقسام"] a[aria-current]`,
    );
    if (links)
      Array.from(links)
        .findLast((link) => link.getClientRects().length > 0)
        ?.focus({ preventScroll: true });
  }, [top]);
  const label = compact ? "استخدم العرض المريح" : "استخدم العرض المكثف";
  const button = (
    <div className={clsx("flex gap-2", !top && "lg:folded:flex-col")}>
      <PositionButton
        top={top}
        change={() => {
          switching.current = true;
          change();
        }}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        title={label}
        className="hidden size-11 shrink-0 place-items-center rounded-field border border-white/15 text-on-brand-muted hover:bg-white/10 hover:text-white lg:grid"
      >
        <ListCollapse aria-hidden className="size-5" />
      </button>
    </div>
  );
  return (
    <div
      ref={shell}
      data-density={compact ? "compact" : "normal"}
      data-navigation={top ? "top" : "side"}
      className={clsx(
        "min-h-dvh",
        top ? "flex flex-col [&>main]:flex-1" : "lg:grid lg:grid-cols-[auto_minmax(0,1fr)]",
      )}
    >
      {top ? (
        <TopMenu switcher={button} />
      ) : (
        <>
          <SideMenu switcher={button} />
          {inMenu && (
            <div className="on-blue bg-side px-4 py-2 lg:hidden">
              {button}
              <StaffFavorites horizontal />
            </div>
          )}
        </>
      )}
      {children}
      {!top && <PhoneTabs />}
    </div>
  );
}

function PositionButton({ top, change }: { top: boolean; change: () => void }) {
  const Icon = top ? PanelRight : PanelTop;
  const label = top ? "استخدم الشريط الجانبي" : "استخدم الشريط العلوي";
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={change}
      className={clsx(
        "flex h-11 shrink-0 items-center justify-center gap-2 rounded-field border border-white/15 text-on-brand-muted transition-colors hover:bg-white/10 hover:text-white",
        top ? "px-3 max-sm:w-11" : "min-w-0 flex-1 lg:folded:flex-none",
      )}
    >
      <Icon aria-hidden className="size-4.5 shrink-0" />
      <span className={clsx("text-xs font-semibold", top ? "max-sm:hidden" : "lg:folded:hidden")}>
        {label}
      </span>
    </button>
  );
}

function usePreference(key: string, on: string, off: string) {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem(key) === on;
    } catch {
      return false;
    }
  });
  const toggle = () => {
    setEnabled(!enabled);
    try {
      localStorage.setItem(key, enabled ? off : on);
    } catch {
      // يبقى الاختيار حتى يغادر اللوحة إذا منع المتصفح الحفظ
    }
  };
  return [enabled, toggle] as const;
}
