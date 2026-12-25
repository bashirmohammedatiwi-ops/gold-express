"use client";

import { WithBranch } from "@/components/with-branch";
import { DispatchBoard } from "@/features/dispatch/dispatch-board";

export default function DispatchPage() {
  return <WithBranch title="التوزيع">{(branch) => <DispatchBoard branch={branch} />}</WithBranch>;
}
