import { type ReactNode, Suspense } from "react";
import { PhoneTabs } from "@/components/phone-tabs";
import { SessionGate } from "@/components/session-gate";
import { SideMenu } from "@/components/side-menu";
import { MyChargeNotice } from "@/features/charges/my-charge-notice";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <div className="min-h-dvh lg:grid lg:grid-cols-[14.75rem_minmax(0,1fr)]">
        <SideMenu />
        <main className="flex min-w-0 flex-col max-lg:min-h-[calc(100dvh-3.75rem)]">
          <MyChargeNotice />
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)]">
            <Suspense>{children}</Suspense>
          </div>
        </main>
        <PhoneTabs />
      </div>
    </SessionGate>
  );
}
