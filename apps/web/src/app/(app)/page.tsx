"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BranchBoard } from "@/features/branches/branch-board";
import { AccountsBoard } from "@/features/home/accounts-board";
import { CompanyBoard } from "@/features/home/company-board";
import { homeOf, worksInAccounts } from "@/lib/nav";
import { useMe } from "@/lib/queries";

/** من رئيسيته شاشة عمله يذهب إليها، والفرع يفتح يومه، وما فوقه لوحة الشركة */
export default function HomePage() {
  const me = useMe();
  const router = useRouter();
  const home = homeOf(me);
  useEffect(() => {
    if (home !== "/") router.replace(home);
  }, [home, router]);
  if (home !== "/") return null;
  if (worksInAccounts(me)) return <AccountsBoard />;
  return me.branchId === null ? <CompanyBoard /> : <BranchBoard branchId={me.branchId} home />;
}
