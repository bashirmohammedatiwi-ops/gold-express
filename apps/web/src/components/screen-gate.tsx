"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { closedTo } from "@/lib/nav";
import { useMe } from "@/lib/queries";
import { Page } from "./page";
import { ButtonLink, NotAllowed, Panel } from "./ui";

/** من فتح برابط شاشة ليست من عمله يُقال له ذلك مرة واحدة، بدل بطاقات فيها كلها خطأ */
export function ScreenGate({ children }: { children: ReactNode }) {
  const closed = closedTo(useMe(), usePathname());
  if (!closed) return children;
  return (
    <Page narrow title={closed.label}>
      <Panel>
        <NotAllowed title="هذه الشاشة ليست من صلاحيتك">
          <ButtonLink href="/">إلى الرئيسية</ButtonLink>
        </NotAllowed>
      </Panel>
    </Page>
  );
}
