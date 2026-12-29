import { type ReactNode, Suspense } from "react";
import { ConnectionBar } from "@/components/connection-bar";
import { SessionGate } from "@/components/session-gate";

/** المسح يملأ الشاشة كلها، بلا قائمة */
export default function ScanLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <ConnectionBar />
      <Suspense>{children}</Suspense>
    </SessionGate>
  );
}
