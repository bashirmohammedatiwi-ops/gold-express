import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { ConnectionBar } from "@/components/connection-bar";
import { Main, SkipLink } from "@/components/main";
import { UnsavedGuard } from "@/components/unsaved-guard";
import { MemberGate } from "@/features/portal/session/member-gate";
import { PortalMenu } from "@/features/portal/shell/menu";
import { PortalScreenGate } from "@/features/portal/shell/page";
import { PortalTabs } from "@/features/portal/shell/tabs";

// اسم اللسان من PortalPage
export const metadata: Metadata = { title: null };

export default function InsideLayout({ children }: { children: ReactNode }) {
  return (
    <MemberGate>
      <SkipLink />
      <div className="min-h-dvh lg:grid lg:grid-cols-[auto_minmax(0,1fr)]">
        <PortalMenu />
        <Main>
          <ConnectionBar />
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)]">
            <Suspense>
              <PortalScreenGate>{children}</PortalScreenGate>
            </Suspense>
          </div>
        </Main>
        <PortalTabs />
      </div>
      <UnsavedGuard />
    </MemberGate>
  );
}
