"use client";

import { WithBranch } from "@/components/with-branch";
import { RefusalReport } from "@/features/scans/refusal-report";

export default function ScanRefusalsPage() {
  return (
    <WithBranch title="أسباب رفض المسح">{(branch) => <RefusalReport branch={branch} />}</WithBranch>
  );
}
