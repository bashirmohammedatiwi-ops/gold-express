"use client";

import { WithBranch } from "@/components/with-branch";
import { ReturnsDesk } from "@/features/returns/returns-desk";

export default function ReturnsPage() {
  return <WithBranch title="الراجع">{(branch) => <ReturnsDesk branch={branch} />}</WithBranch>;
}
