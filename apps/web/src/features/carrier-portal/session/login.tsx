"use client";

import type { CodeSource } from "@dahab/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";
import { Button, IconTile, Panel, Row, Rows } from "@/components/ui";
import { ByMessage } from "@/features/portal/session/by-message";
import { Back, CodeStep, EnterStep, NewPasswordStep } from "@/features/portal/session/steps";
import { type MemberLoginFlow, useMemberLogin } from "@/features/portal/session/use-member-login";
import { EntryFrame } from "@/features/session/entry-frame";
import { RequestError } from "@/lib/api";
import { carrierCodeSourceQuery, carrierMeQuery } from "../queries";

const MOTTO = (
  <>
    كل شحنة تعرفون أين هي،
    <br />
    وكل دينار تعرفون لمن هو.
  </>
);

/** الدخول وأول مرة. الخطوات نفسها التي يدخل بها التاجر، بلا تطبيق مصادقة */
export function CarrierLoginScreen() {
  const router = useRouter();
  const client = useQueryClient();
  const me = useQuery(carrierMeQuery);
  const source = useQuery(carrierCodeSourceQuery);
  const enter = () => client.resetQueries({ queryKey: carrierMeQuery.queryKey });
  const flow = useMemberLogin(enter, "carrier-app");
  const isIn = me.isSuccess;
  useEffect(() => {
    if (isIn) router.replace("/");
  }, [isIn, router]);

  if (me.isPending || isIn) {
    return <main className="grid min-h-dvh place-items-center text-sm text-muted">لحظة…</main>;
  }
  if (!(me.error instanceof RequestError && me.error.status === 401)) {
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
      {flow.step !== "enter" && <Back onBack={() => flow.go("enter")} />}
    </EntryFrame>
  );
}

function shownFor(
  flow: MemberLoginFlow,
  from: CodeSource | undefined,
  enter: () => void,
): { title: string; text: ReactNode; body: ReactNode } {
  const { step, left, phone } = flow;
  if (step === "forgot") {
    return from !== "message" && from !== undefined
      ? { title: "تدخل بكلمة مؤقتة", text: "تأخذها ممن أضافك.", body: <AskThem /> }
      : {
          title: "اختر كلمة سر",
          text: "نرسل رمزاً إلى هاتفك المسجل عندنا.",
          body: <ByMessage phone={phone} onIn={enter} door="carrier-app" />,
        };
  }
  if (left && step === "password") {
    return {
      title: "اختر كلمة سر لك",
      text: "الكلمة التي أُعطيت لك مؤقتة.",
      body: <NewPasswordStep flow={flow} left={left} />,
    };
  }
  if (left && step === "code") {
    return {
      title: "اكتب الرمز",
      text: (
        <>
          هذا الجهاز جديد على حسابك. أرسلنا رمزاً إلى <bdi dir="ltr">{phone}</bdi>.
        </>
      ),
      body: <CodeStep flow={flow} left={left} />,
    };
  }
  return {
    title: "بوابة شركات التوصيل",
    text: "شحنات ذهب اكسبرس التي عندكم، وحسابها.",
    body: <EnterStep flow={flow} />,
  };
}

/** الرسائل مغلقة: الكلمة الأولى من يد من أضافه */
const AskThem = () => (
  <>
    <Panel>
      <Rows>
        <Row
          mark={<IconTile icon={Users} tone="brand" />}
          title="موظف في الشركة"
          detail="يعطيك مديرك كلمة مؤقتة من «المستخدمون»"
        />
        <Row
          mark={<IconTile icon={Building2} tone="brand" />}
          title="مدير الشركة"
          detail="اتصل بمن تتعامل معه في ذهب اكسبرس، ويعطيك كلمة مؤقتة"
        />
      </Rows>
    </Panel>
    <p>اكتبها مكان كلمة السر، ثم تختار كلمتك أنت.</p>
  </>
);
