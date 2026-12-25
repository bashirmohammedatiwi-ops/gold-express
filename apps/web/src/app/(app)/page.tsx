"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BranchBoard } from "@/features/branches/branch-board";
import { CompanyBoard } from "@/features/home/company-board";
import { worksAtCashDesk, worksInStore } from "@/lib/nav";
import { useMe } from "@/lib/queries";

/** لكل عمل رئيسيته: المخزن قائمة المسح، والمحاسب نقد المندوبين، والفرع يومه، وما فوقه لوحة الشركة */
export default function HomePage() {
  const me = useMe();
  const router = useRouter();
  const work = worksInStore(me) ? "/store" : worksAtCashDesk(me) ? "/cash" : null;
  useEffect(() => {
    if (work) router.replace(work);
  }, [work, router]);
  if (work) return null;
  return me.branchId === null ? <CompanyBoard /> : <BranchBoard branchId={me.branchId} home />;
}
