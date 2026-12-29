"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Centered } from "@/components/session-gate";
import { Button } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { memberMeQuery } from "../queries";
import { ChoosePlace } from "./places";

/** ما بعده لا يُعرض إلا لمن دخل واختار متجره. جلسة موظف الشركة لا تفتحه، فلها كوكي آخر واسم آخر */
export function MemberGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: me, error, refetch } = useQuery(memberMeQuery);
  const mustSignIn = error instanceof RequestError && error.status === 401;
  useEffect(() => {
    if (mustSignIn) router.replace("/login");
  }, [mustSignIn, router]);

  if (error && !mustSignIn && !me) {
    return (
      <Centered>
        <p role="alert">{error.message}</p>
        <Button onClick={() => refetch()}>حاول مرة ثانية</Button>
      </Centered>
    );
  }
  if (!me || mustSignIn) return <Centered>لحظة…</Centered>;
  return me.current ? children : <ChoosePlace me={me} />;
}
