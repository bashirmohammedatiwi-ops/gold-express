"use client";

import {
  ACTIVATION_STATES,
  type Activation,
  type ActivationPage,
  type ActivationStarted,
  can,
  type MerchantFile,
} from "@dahab/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PaperDialog } from "@/components/paper-dialog";
import { PasswordDialog } from "@/components/password-dialog";
import {
  Badge,
  Button,
  Dialog,
  FormActions,
  FormError,
  fieldErrors,
  Panel,
  PanelTitle,
  TextField,
  type Tone,
} from "@/components/ui";
import { api } from "@/lib/api";
import { downloadFile } from "@/lib/download";
import { formObject } from "@/lib/form";
import { formatMoment } from "@/lib/format";
import { activationQuery, useMe, useSave } from "@/lib/queries";

const TONES: Record<Activation["state"], Tone> = {
  started: "warn",
  set_up: "warn",
  sent: "warn",
  approved: "good",
  refused: "bad",
};
/** ما بقي، بكلمات من يقف التاجر أمامه */
const NEXT: Record<Activation["state"], string> = {
  started: "يفتح التاجر التطبيق بكلمته المؤقتة، ويختار كلمة جديدة.",
  set_up: "دخل من هاتفه. اطبع الورقة ووقّعها معه بعد أن ترى هويته، ثم صوّرها.",
  sent: "تتصل به الإدارة العامة على رقم عقده. حتى توافق يسجل الشحنات، ولا يخرج ماله.",
  approved: "حسابه يعمل كاملاً. إذا نسي كلمته أو ضاع هاتفه يحضر ويُعاد التفعيل، ويقف ماله معه.",
  refused: "لا يدخل بالكلمة المؤقتة، ولا يخرج ماله حتى تفعيل جديد.",
};
const NOT_YET = "لا يدخل التاجر التطبيق قبل أن يحضر إلى الفرع ومعه هويته.";

/** دخول التاجر والرسائل مغلقة: يبدأ في الفرع بحضوره، وتنهيه الإدارة العامة باتصال */
export function ActivationPanel({ merchant }: { merchant: MerchantFile }) {
  const { data } = useQuery(activationQuery(merchant.id));
  const isOpen = data?.latest && !data.latest.decidedAt;
  if (!data?.isNeeded && !isOpen) return null;
  return <Activating merchant={merchant} page={data} />;
}

function Activating({ merchant, page }: { merchant: MerchantFile; page: ActivationPage }) {
  const { latest } = page;
  const mayWrite = can(useMe(), "merchants.write") && merchant.isActive;
  const [dialog, setDialog] = useState<"start" | "paper">();
  const [given, setGiven] = useState<ActivationStarted>();
  const print = useMutation({
    mutationFn: ({ id }: Activation) => downloadFile(`/activations/${id}/paper`),
  });
  return (
    <Panel>
      <PanelTitle
        aside={
          latest && <Badge tone={TONES[latest.state]}>{ACTIVATION_STATES[latest.state]}</Badge>
        }
      >
        دخوله إلى التطبيق
      </PanelTitle>
      <div className="grid gap-4 p-5">
        <p>
          {latest ? NEXT[latest.state] : NOT_YET}
          {latest?.state === "started" && page.linksApp && " ثم يربط تطبيق المصادقة على هاتفه."}
        </p>
        {latest && <Story activation={latest} />}
        {mayWrite && (
          <div className="flex flex-wrap gap-2.5">
            {latest?.state === "set_up" && (
              <>
                <Button onClick={() => setDialog("paper")}>أرفق الورقة الموقّعة</Button>
                <Button
                  variant="secondary"
                  busy={print.isPending}
                  onClick={() => print.mutate(latest)}
                >
                  اطبع الورقة
                </Button>
              </>
            )}
            {page.isNeeded && (
              <Button variant={latest ? "quiet" : "secondary"} onClick={() => setDialog("start")}>
                {latest ? "أعد التفعيل من البداية" : "ابدأ التفعيل وهو أمامك"}
              </Button>
            )}
          </div>
        )}
        <FormError error={print.error} />
      </div>
      {dialog === "start" && (
        <StartDialog
          merchant={merchant}
          onStarted={(started) => {
            setDialog(undefined);
            setGiven(started);
          }}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === "paper" && latest && (
        <PaperDialog
          path={`/activations/${latest.id}`}
          title="ورقة التفعيل الموقّعة"
          description="صوّرها واضحة، وفيها اسمه ورقم هويته وتوقيعه."
          isNumbered={false}
          onClose={() => setDialog(undefined)}
        />
      )}
      {given && (
        <PasswordDialog
          name={merchant.name}
          phone={given.activation.phone}
          password={given.temporaryPassword}
          afterwards={page.linksApp ? "ثم يربط تطبيق المصادقة" : "ثم يدخل مباشرة"}
          onClose={() => setGiven(undefined)}
        />
      )}
    </Panel>
  );
}

function Story({ activation }: { activation: Activation }) {
  const { phone, contractPhone, startedByName, startedAt, decidedAt, decidedByName, note } =
    activation;
  return (
    <p className="text-sm text-muted">
      بدأه {startedByName} {formatMoment(startedAt)}.
      {phone !== contractPhone && (
        <>
          {" "}
          الرقم الجديد <bdi dir="ltr">{phone}</bdi>.
        </>
      )}
      {decidedAt && ` ${decidedByName ?? "النظام"} ${formatMoment(decidedAt)}: ${note}.`}
    </p>
  );
}

function StartDialog({
  merchant,
  onStarted,
  onClose,
}: {
  merchant: MerchantFile;
  onStarted: (started: ActivationStarted) => void;
  onClose: () => void;
}) {
  const save = useSave((phone: string | undefined) =>
    api<ActivationStarted>(`/merchants/${merchant.id}/activation`, {
      method: "POST",
      body: { phone: phone || null },
    }),
  );
  return (
    <Dialog
      title="تفعيل حساب التاجر"
      description="شاهد هويته أولاً. تظهر لك كلمة مؤقتة يكتبها في هاتفه أمامك."
      onClose={onClose}
    >
      <form
        onSubmit={(event) => save.mutate(formObject(event).phone, { onSuccess: onStarted })}
        className="grid gap-4"
      >
        <p>
          رقم عقده <bdi dir="ltr">{merchant.phone}</bdi>. إذا كان يدخل بكلمة سابقة يخرج من كل
          أجهزته، ويقف ماله حتى توافق الإدارة العامة.
        </p>
        <TextField
          label="رقمه الجديد، إذا تبدل"
          name="phone"
          inputMode="tel"
          dir="ltr"
          hint="تتصل الإدارة العامة برقم العقد القديم لا بهذا"
          error={fieldErrors(save.error).phone}
        />
        <FormActions save={save} label="أعطه كلمة مؤقتة" onCancel={onClose} />
      </form>
    </Dialog>
  );
}
