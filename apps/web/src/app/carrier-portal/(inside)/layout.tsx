import type { Metadata } from "next";
import { type ReactNode, Suspense } from "react";
import { ConnectionBar } from "@/components/connection-bar";
import { Main, SkipLink } from "@/components/main";
import { UnsavedGuard } from "@/components/unsaved-guard";
import { CarrierGate } from "@/features/carrier-portal/session/gate";
import { CarrierMenu, CarrierTabs } from "@/features/carrier-portal/shell/menu";
import { CarrierScreenGate } from "@/features/carrier-portal/shell/page";

// اسم اللسان من CarrierPage
export const metadata: Metadata = { title: null };

export default function InsideLayout({ children }: { children: ReactNode }) {
  return (
    <CarrierGate>
      <SkipLink />
      <div className="min-h-dvh lg:grid lg:grid-cols-[auto_minmax(0,1fr)]">
        <CarrierMenu />
        <Main>
          <ConnectionBar />
          <div className="grid flex-1 grid-cols-[minmax(0,1fr)]">
            <Suspense>
              <CarrierScreenGate>{children}</CarrierScreenGate>
            </Suspense>
          </div>
        </Main>
        <CarrierTabs />
      </div>
      <UnsavedGuard />
    </CarrierGate>
  );
}
