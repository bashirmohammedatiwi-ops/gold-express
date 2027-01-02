"use client";

import { Check, MapPin, Phone, Smartphone } from "lucide-react";
import { useEffect } from "react";
import { Button, FormError, IconTile, Notice, Panel, Row, Rows } from "@/components/ui";
import { RequestError } from "@/lib/api";
import type { MemberLoginFlow } from "./use-member-login";

const ASK_AGAIN_MS = 4000;

/** الرموز مطفأة، والجهاز جديد: ينتظر «نعم، أنا» من جهاز دخل منه سابقاً، ثم يدخل وحده */
export function ApprovalStep({ flow }: { flow: MemberLoginFlow }) {
  const { send, go } = flow;
  const { mutate, isPending, error } = send;
  const isRefused = error instanceof RequestError && error.status >= 400 && error.status < 500;
  useEffect(() => {
    if (isPending || isRefused) return;
    const timer = setTimeout(() => mutate({}), ASK_AGAIN_MS);
    return () => clearTimeout(timer);
  }, [isPending, isRefused, mutate]);
  return (
    <>
      <Panel>
        <Rows>
          <Row
            mark={<IconTile icon={Smartphone} tone="brand" />}
            title="افتح حسابك على الجهاز الذي تستعمله"
            detail="التطبيق في هاتفك، أو هذه البوابة على حاسوبك"
          />
          <Row
            mark={<IconTile icon={Check} tone="brand" />}
            title="اضغط «نعم، أنا» في الرئيسية"
            detail="ثم تدخل من هنا وحدك"
          />
        </Rows>
      </Panel>
      {isRefused ? <FormError error={error} /> : <Notice tone="warn">ننتظر موافقتك…</Notice>}
      <Button variant="secondary" onClick={() => go("lost-app")}>
        ضاع جهازي الأول
      </Button>
    </>
  );
}

/** لا جهاز له يوافق منه: يحضر، فيُفتح حسابه من جديد */
export const NoOldDeviceStep = () => (
  <>
    <Panel>
      <Rows>
        <Row
          mark={<IconTile icon={MapPin} tone="brand" />}
          title="احضر بهويتك إلى فرعك"
          detail="رقم الفرع مكتوب في عقدك"
        />
        <Row
          mark={<IconTile icon={Smartphone} tone="brand" />}
          title="تدخل من هاتفك الجديد بكلمة مؤقتة"
          detail="وتوقّع ورقة، ويخرج حسابك من كل جهاز قبله"
        />
        <Row
          mark={<IconTile icon={Phone} tone="brand" />}
          title="نتصل بك ثم نوافق"
          detail="على الرقم المكتوب في عقدك"
        />
      </Rows>
    </Panel>
    <Notice tone="good">
      مالك محفوظ، ولا يخرج منه شيء حتى تكتمل الموافقة. وطلباتك المفتوحة تكمل طريقها.
    </Notice>
  </>
);
