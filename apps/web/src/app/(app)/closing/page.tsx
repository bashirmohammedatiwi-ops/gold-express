"use client";

import { WithBranch } from "@/components/with-branch";
import { ClosingQueue } from "@/features/couriers/closing-queue";

export default function ClosingPage() {
  return (
    <WithBranch title="رجوع المندوبين">{(branch) => <ClosingQueue branch={branch} />}</WithBranch>
  );
}
