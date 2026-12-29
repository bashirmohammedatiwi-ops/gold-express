"use client";

import { WithBranch } from "@/components/with-branch";
import { LiveMonitor } from "@/features/scans/live-monitor";

export default function LiveScansPage() {
  return (
    <WithBranch title="شاشة المراقبة">{(branch) => <LiveMonitor branch={branch} />}</WithBranch>
  );
}
