import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "بوابة شركات التوصيل · ذهب اكسبرس", template: "%s · ذهب اكسبرس" },
};

/** بوابة شركات التوصيل. تُفتح باسمها وحده، راجع src/lib/hosts.ts */
export default function CarrierPortalLayout({ children }: { children: ReactNode }) {
  return children;
}
