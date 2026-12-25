"use client";

import { BranchBoard } from "@/features/branches/branch-board";
import { CompanyBoard } from "@/features/home/company-board";
import { useMe } from "@/lib/queries";

/** من يعمل في فرع واحد يفتح لوحة فرعه مباشرة */
export default function HomePage() {
  const { branchId } = useMe();
  return branchId === null ? <CompanyBoard /> : <BranchBoard branchId={branchId} home />;
}
