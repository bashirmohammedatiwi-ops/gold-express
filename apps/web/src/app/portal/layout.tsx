import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "بوابة التاجر · ذهب اكسبرس", template: "%s · ذهب اكسبرس" },
};

/** بوابة التاجر. تُفتح باسمها وحده، راجع src/lib/hosts.ts */
export default function PortalLayout({ children }: { children: ReactNode }) {
  return children;
}
