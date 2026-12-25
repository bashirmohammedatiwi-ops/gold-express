"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BranchBoard } from "@/features/branches/branch-board";
import { CompanyBoard } from "@/features/home/company-board";
import { worksInStore } from "@/lib/nav";
import { useMe } from "@/lib/queries";

/** لكل عمل رئيسيته: المخزن قائمة المسح، والفرع يومه، وما فوقه لوحة الشركة */
export default function HomePage() {
  const me = useMe();
  const router = useRouter();
  const toStore = worksInStore(me);
  useEffect(() => {
    if (toStore) router.replace("/store");
  }, [toStore, router]);
  if (toStore) return null;
  return me.branchId === null ? <CompanyBoard /> : <BranchBoard branchId={me.branchId} home />;
}
