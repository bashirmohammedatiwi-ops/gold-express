"use client";

import clsx from "clsx";
import { PanelRight, PanelTop } from "lucide-react";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useMe } from "@/lib/queries";
import { PhoneTabs } from "./phone-tabs";
import { SideMenu } from "./side-menu";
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
  const [top, setTop] = useState(() => {
    try {
      return localStorage.getItem(setting) === "top";
    } catch {
      return false;
    }
  });
  const change = () => {
    setTop(!top);
    try {
      localStorage.setItem(setting, top ? "side" : "top");
    } catch {
      // يبقى الاختيار حتى يغادر اللوحة إذا منع المتصفح الحفظ
    }
  };
  const button = <PositionButton top={top} change={change} />;
  return (
    <div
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
          {inMenu && <div className="on-blue bg-side px-4 py-2 lg:hidden">{button}</div>}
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
        top ? "px-3 max-sm:w-11" : "w-full",
      )}
    >
      <Icon aria-hidden className="size-4.5 shrink-0" />
      <span className={clsx("text-xs font-semibold", top ? "max-sm:hidden" : "lg:folded:hidden")}>
        {label}
      </span>
    </button>
  );
}
