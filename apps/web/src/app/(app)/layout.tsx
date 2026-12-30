import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { ConnectionBar } from "@/components/connection-bar";
import { Main, SkipLink } from "@/components/main";
import { ScreenGate } from "@/components/screen-gate";
import { SessionGate } from "@/components/session-gate";
import { StaffNavigation } from "@/components/staff-navigation";
import { UnsavedGuard } from "@/components/unsaved-guard";
import { MyChargeNotice } from "@/features/charges/my-charge-notice";
import { WorkBar } from "@/features/session/work-bar";

// اسم اللسان من Page، فلا يُكتب اسم الشاشة مرتين
export const metadata: Metadata = { title: null };

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <SkipLink />
      <StaffNavigation>
        <Main>
          <ConnectionBar />
          <WorkBar />
          <MyChargeNotice />
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)]">
            <Suspense>
              <ScreenGate>{children}</ScreenGate>
            </Suspense>
          </div>
        </Main>
      </StaffNavigation>
      <UnsavedGuard />
    </SessionGate>
  );
}
