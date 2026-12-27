"use client";

import { WithBranch } from "@/components/with-branch";
import { StoreDesk } from "@/features/store/store-desk";

export default function StorePage() {
  return <WithBranch title="عمل المخزن">{(branch) => <StoreDesk branch={branch} />}</WithBranch>;
}
