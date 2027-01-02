"use client";

import type { CodeSource, MemberLogin } from "@dahab/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { Button } from "@/components/ui";
import { EntryFrame } from "@/features/session/entry-frame";
import { RequestError } from "@/lib/api";
import { codeSourceQuery, memberMeQuery } from "../queries";
import { ApprovalStep, NoOldDeviceStep } from "./approval";
import { ByMessage } from "./by-message";
import { MOTTO } from "./motto";
import {
  Back,
  CodeStep,
  EnterStep,
  InPersonStep,
  LinkAppStep,
  LinkedStep,
  LostAppStep,
  NewPasswordStep,
} from "./steps";
import { type MemberLoginFlow, useMemberLogin } from "./use-member-login";

interface Shown {
  title: string;
  text: ReactNode;
  body: ReactNode;
}

/** الدخول وأول مرة. من دخل سابقاً يُنقل إلى رئيسيته */
export function MemberLoginScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const me = useQuery(memberMeQuery);
  const source = useQuery(codeSourceQuery);
  const enter = () => client.resetQueries({ queryKey: memberMeQuery.queryKey });
  const flow = useMemberLogin(enter);
  const isIn = me.isSuccess && flow.step !== "linked";
  useEffect(() => {
    if (isIn) router.replace("/");
  }, [isIn, router]);

  const isSignedOut = me.error instanceof RequestError && me.error.status === 401;
  if (me.isPending || isIn) {
    return <main className="grid min-h-dvh place-items-center text-sm text-muted">لحظة…</main>;
  }
  if (me.error && !isSignedOut) {
    return (
      <EntryFrame title="البوابة غير متاحة الآن" text={me.error.message} motto={MOTTO}>
        <Button onClick={() => me.refetch()}>حاول مرة ثانية</Button>
      </EntryFrame>
    );
  }
  const { title, text, body } = shownFor(flow, source.data?.from, enter);
  return (
    <EntryFrame title={title} text={text} motto={MOTTO}>
      {body}
      {flow.step !== "enter" && flow.step !== "linked" && (
        <Back onBack={() => flow.go(flow.step === "lost-app" ? beforeLost(flow) : "enter")} />
      )}
    </EntryFrame>
  );
}

function shownFor(flow: MemberLoginFlow, from: CodeSource | undefined, enter: () => void): Shown {
  const { step, left, phone } = flow;
  if (step === "forgot") {
    return from !== "message" && from !== undefined
      ? {
          title: "تدخل بكلمة مؤقتة",
          text: "تأخذها ممن يعرفك.",
          body: <InPersonStep />,
        }
      : {
          title: "اختر كلمة سر",
          text: "نرسل رمزاً إلى هاتفك المسجل عندنا.",
          body: <ByMessage phone={phone} onIn={enter} />,
        };
  }
  if (step === "lost-app") {
    return {
      title: "نفعّله من جديد في الفرع",
      text: "لا يدخل حسابك إلا أنت، فنراك أولاً.",
      body: flow.left?.needsApproval ? <NoOldDeviceStep /> : <LostAppStep />,
    };
  }
  if (step === "linked") {
    return {
      title: "هاتفك مربوط",
      text: "بقي شيئان، وليس عليك إلا الأول.",
      body: <LinkedStep onIn={enter} />,
    };
  }
  return left && step !== "enter"
    ? afterPassword(flow, left)
    : {
        title: "بوابة التاجر",
        text: "طلباتك ومالك في مكان واحد. ادخل بالرقم نفسه في التطبيق.",
        body: <EnterStep flow={flow} />,
      };
}

/** من أين قال إن هاتفه ضاع */
const beforeLost = ({ left }: MemberLoginFlow) => (left?.needsApproval ? "approval" : "code");

function afterPassword(flow: MemberLoginFlow, left: MemberLogin): Shown {
  if (flow.step === "link" && left.setup) {
    return {
      title: "اربط تطبيق المصادقة",
      text: "تطبيق مجاني يعطيك رمزاً يتغير كل نصف دقيقة، فلا تكفي كلمة السر لمن عرفها.",
      body: <LinkAppStep flow={flow} setup={left.setup} />,
    };
  }
  if (flow.step === "password") {
    return {
      title: "اختر كلمة سر لك",
      text: "الكلمة التي أُعطيت لك مؤقتة.",
      body: <NewPasswordStep flow={flow} left={left} />,
    };
  }
  if (flow.step === "approval") {
    return {
      title: "وافق من جهازك الأول",
      text: "هذا الجهاز جديد على حسابك، فلا يدخل قبل أن تقول إنه أنت.",
      body: <ApprovalStep flow={flow} />,
    };
  }
  return {
    title: "اكتب الرمز",
    text:
      left.codeFrom === "app" ? (
        "هذا الجهاز جديد على حسابك. افتح تطبيق المصادقة، واكتب الرمز تحت «ذهب اكسبرس»."
      ) : (
        <>
          هذا الجهاز جديد على حسابك. أرسلنا رمزاً إلى <bdi dir="ltr">{flow.phone}</bdi>.
        </>
      ),
    body: <CodeStep flow={flow} left={left} />,
  };
}
