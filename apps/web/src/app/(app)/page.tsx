"use client";

import type { Me } from "@dahab/shared";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BranchBoard } from "@/features/branches/branch-board";
import { AccountsBoard } from "@/features/home/accounts-board";
import { CompanyBoard } from "@/features/home/company-board";
import {
  worksAtCashDesk,
  worksAtEntry,
  worksInAccounts,
  worksInFollowUp,
  worksInStore,
} from "@/lib/nav";
import { useMe } from "@/lib/queries";

function workOf(me: Me["user"]): string | null {
  if (worksInFollowUp(me)) return "/follow-ups/task";
  if (worksInStore(me)) return "/store";
  if (worksAtEntry(me)) return "/shipments/entry";
  return worksAtCashDesk(me) ? "/cash" : null;
}

/** لكل عمل رئيسيته: المتابعة مهمتها، والمخزن قائمة المسح، والمحاسب نقد المندوبين، والكاتب وصله، والفرع يومه، وما فوقه لوحة الشركة */
export default function HomePage() {
  const me = useMe();
  const router = useRouter();
  const work = workOf(me);
  useEffect(() => {
    if (work) router.replace(work);
  }, [work, router]);
  if (work) return null;
  if (worksInAccounts(me)) return <AccountsBoard />;
  return me.branchId === null ? <CompanyBoard /> : <BranchBoard branchId={me.branchId} home />;
}
