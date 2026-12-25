import { type ReactNode, Suspense } from "react";
import { SessionGate } from "@/components/session-gate";

/** المسح يملأ الشاشة كلها، بلا قائمة */
export default function ScanLayout({ children }: { children: ReactNode }) {
  return (
    <SessionGate>
      <Suspense>{children}</Suspense>
    </SessionGate>
  );
}
