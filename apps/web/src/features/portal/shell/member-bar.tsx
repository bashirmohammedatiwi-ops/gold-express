"use client";

import { JOBS } from "@dahab/shared";
import { IdentityBar } from "@/components/identity-bar";
import { useMember } from "../queries";

export const LOGOUT = "/merchant-app/auth/logout";

/** من دخل وعند أي متجر، والوضع الليلي والخروج */
export function MemberBar() {
  const { fullName, merchantName, job } = useMember();
  return (
    <IdentityBar
      name={merchantName}
      detail={`${fullName}، ${JOBS[job].label}`}
      account={{ href: "/account", label: "حسابي" }}
      logout={LOGOUT}
    />
  );
}
