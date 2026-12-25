import { type ReactNode, Suspense } from "react";
import { PhoneTabs } from "@/components/phone-tabs";
import { SessionGate } from "@/components/session-gate";
import { SideMenu } from "@/components/side-menu";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <div className="min-h-dvh lg:grid lg:grid-cols-[14.75rem_minmax(0,1fr)]">
        <SideMenu />
        <main className="grid min-w-0 grid-cols-[minmax(0,1fr)] max-lg:min-h-[calc(100dvh-3.75rem)]">
          <Suspense>{children}</Suspense>
        </main>
        <PhoneTabs />
      </div>
    </SessionGate>
  );
}
