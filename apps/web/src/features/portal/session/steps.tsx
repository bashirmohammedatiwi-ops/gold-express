"use client";

import { type MemberLogin, PASSWORD_MIN } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { MapPin, PenLine, Phone, Smartphone, Store, Users } from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import { StepsLine } from "@/components/steps-line";
import {
  Button,
  CopyButton,
  FormError,
  fieldErrors,
  IconTile,
  Notice,
  Panel,
  Row,
  Rows,
  TextField,
} from "@/components/ui";
import { CodeField } from "@/features/session/code-field";
import { formObject } from "@/lib/form";
import type { MemberLoginFlow } from "./use-member-login";

const SETUP = ["كلمة سر", "التطبيق", "الموافقة"] as const;
/** خطوات صاحب الحساب وهو واقف في الفرع */
const SetupLine = ({ at }: { at: number }) => (
  <StepsLine
    label="خطوات التفعيل"
    steps={SETUP.map((label, index) => ({
      label,
      state: index < at ? "done" : index === at ? "now" : "next",
    }))}
  />
);

export const Back = ({ onBack, label = "رجوع" }: { onBack: () => void; label?: string }) => (
  <Button variant="quiet" className="self-center" onClick={onBack}>
    {label}
  </Button>
);

export function EnterStep({ flow }: { flow: MemberLoginFlow }) {
  const { send, phone, go } = flow;
  const errors = fieldErrors(send.error);
  return (
    <form onSubmit={(event) => send.mutate(formObject(event))} className="flex flex-col gap-4">
      <TextField
        label="رقم الموبايل"
        name="phone"
        type="tel"
        dir="ltr"
        autoComplete="username"
        placeholder="0770 123 4567"
        defaultValue={phone}
        required
        autoFocus
        error={errors.phone}
      />
      <TextField
        label="كلمة السر"
        name="password"
        type="password"
        dir="ltr"
        autoComplete="current-password"
        required
        error={errors.password}
      />
      <FormError error={send.error} />
      <Button type="submit" busy={send.isPending}>
        دخول
      </Button>
      <Button variant="secondary" onClick={() => go("forgot")}>
        أول مرة، أو نسيت كلمة السر
      </Button>
    </form>
  );
}

/** دخل بكلمة يعرفها من أعطاها له، فيختار غيرها */
export function NewPasswordStep({ flow, left }: { flow: MemberLoginFlow; left: MemberLogin }) {
  const { send } = flow;
  const [isDifferent, setDifferent] = useState(false);
  return (
    <form
      onSubmit={(event) => {
        const { newPassword = "", again } = formObject(event);
        setDifferent(newPassword !== again);
        if (newPassword === again) send.mutate({ newPassword });
      }}
      className="flex flex-col gap-4"
    >
      {left.linksApp && <SetupLine at={0} />}
      <TextField
        label="كلمة السر الجديدة"
        name="newPassword"
        type="password"
        dir="ltr"
        autoComplete="new-password"
        minLength={PASSWORD_MIN}
        required
        autoFocus
        error={fieldErrors(send.error).newPassword}
        hint={`${PASSWORD_MIN} أحرف على الأقل. لا تقلها لأحد، ولا لموظفنا.`}
      />
      <TextField
        label="اكتبها مرة ثانية"
        name="again"
        type="password"
        dir="ltr"
        autoComplete="new-password"
        required
        error={isDifferent ? "لا تشبه الأولى" : undefined}
      />
      <FormError error={send.error} />
      <Button type="submit" busy={send.isPending}>
        {left.linksApp ? "احفظ، والتالي" : "احفظ وادخل"}
      </Button>
    </form>
  );
}

/** على الحاسوب يُمسح المربع بالهاتف، ويُكتب أول رمز منه في الشاشة نفسها */
export function LinkAppStep({
  flow,
  setup,
}: {
  flow: MemberLoginFlow;
  setup: NonNullable<MemberLogin["setup"]>;
}) {
  const { send } = flow;
  const image = useQuery({
    queryKey: ["qr", setup.uri],
    queryFn: () => QRCode.toDataURL(setup.uri, { margin: 1, width: 400 }),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  return (
    <form
      onSubmit={(event) => send.mutate({ code: formObject(event).code ?? "" })}
      className="flex flex-col gap-4"
    >
      <SetupLine at={1} />
      <p>
        افتح Google Authenticator أو Microsoft Authenticator في هاتفك، وامسح هذا المربع. ثم اكتب
        الأرقام الستة التي يعرضها.
      </p>
      {image.data && (
        // biome-ignore lint/performance/noImgElement: صورة مولدة محلياً ولا تحتاج تحسيناً
        <img
          src={image.data}
          alt="مربع QR لربط تطبيق المصادقة"
          className="size-48 self-center rounded-lg border border-line"
        />
      )}
      <details className="text-xs text-muted">
        <summary className="min-h-11 content-center">لا تستطيع المسح؟ اكتب المفتاح بيدك</summary>
        <span className="flex flex-wrap items-center gap-2">
          <code dir="ltr" className="flex-1 rounded bg-sand p-2 break-all text-ink">
            {setup.secret}
          </code>
          <CopyButton text={setup.secret} />
        </span>
      </details>
      <CodeField error={fieldErrors(send.error).code} />
      <FormError error={send.error} />
      <Button type="submit" busy={send.isPending}>
        فعّل
      </Button>
    </form>
  );
}

/** قبل أن يغادر الفرع: بقيت الورقة والاتصال */
export const LinkedStep = ({ onIn }: { onIn: () => void }) => (
  <>
    <SetupLine at={2} />
    <Panel>
      <Rows>
        <Row
          mark={<IconTile icon={PenLine} tone="warn" />}
          title="وقّع الورقة عند الموظف"
          detail="يصورها أمامك ويرسلها إلى الإدارة"
        />
        <Row
          mark={<IconTile icon={Phone} tone="brand" />}
          title="نتصل بك لنتأكد أنك أنت"
          detail="على الرقم المكتوب في عقدك"
        />
      </Rows>
    </Panel>
    <Notice tone="good">
      تسجل طلباتك من الآن. طلب المال وتغيير من يستلمه يُفتحان بعد الموافقة.
    </Notice>
    <Button onClick={onIn}>إلى الرئيسية</Button>
  </>
);

export function CodeStep({ flow, left }: { flow: MemberLoginFlow; left: MemberLogin }) {
  const { send, go } = flow;
  const isFromApp = left.codeFrom === "app";
  // ضغطة لا يتغير بعدها شيء في الشاشة يظنها لم تصل
  const isAgain = send.isSuccess && Object.keys(send.variables).length === 0;
  return (
    <form
      onSubmit={(event) => send.mutate({ code: formObject(event).code ?? "" })}
      className="flex flex-col gap-4"
    >
      {isAgain && <Notice tone="good">أرسلنا رمزاً آخر. اكتب آخر رمز وصلك.</Notice>}
      <CodeField error={fieldErrors(send.error).code} />
      <FormError error={send.error} />
      <Button type="submit" busy={send.isPending}>
        ادخل
      </Button>
      {isFromApp ? (
        <Button variant="secondary" onClick={() => go("lost-app")}>
          ضاع هاتفي، أو حذفت التطبيق
        </Button>
      ) : (
        <Button variant="secondary" disabled={send.isPending} onClick={() => send.mutate({})}>
          أرسل رمزاً جديداً
        </Button>
      )}
    </form>
  );
}

/** الرسائل مغلقة: الكلمة الأولى يعطيها من يعرفه */
export const InPersonStep = () => (
  <>
    <Panel>
      <Rows>
        <Row
          mark={<IconTile icon={Store} tone="brand" />}
          title="صاحب الحساب"
          detail="احضر بهويتك إلى فرعك، ويعطيك الموظف كلمة مؤقتة"
        />
        <Row
          mark={<IconTile icon={Users} tone="brand" />}
          title="موظف عند تاجر"
          detail="يعطيك صاحب الحساب كلمة مؤقتة من «الفريق»"
        />
      </Rows>
    </Panel>
    <p>اكتبها مكان كلمة السر، ثم تختار كلمتك أنت.</p>
  </>
);

/** ضاع هاتفه أو تطبيقه. لا طريق من هنا إلى حسابه، بل حضوره بهويته */
export const LostAppStep = () => (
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
          title="تربط التطبيق على هاتفك الجديد"
          detail="وتوقّع ورقة"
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
