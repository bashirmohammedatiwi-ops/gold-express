"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Centered } from "@/components/session-gate";
import { Button } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { carrierMeQuery } from "../queries";

/** ما بعده لا يُعرض إلا لمن دخل من هذه البوابة. جلسة موظفنا أو تاجر لا تفتحها */
export function CarrierGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { data: me, error, refetch } = useQuery(carrierMeQuery);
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
  return me && !mustSignIn ? children : <Centered>لحظة…</Centered>;
}
