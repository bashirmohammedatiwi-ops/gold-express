"use client";

import { type MerchantKey, WEBHOOK_STATES, type Webhook, type WebhookSecret } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import {
  Button,
  Dot,
  type DotTone,
  FormError,
  fieldErrors,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  TextField,
  textLink,
} from "@/components/ui";
import { formObject } from "@/lib/form";
import { formatMoment, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { SureDialog } from "../shell/sure-dialog";
import { webhookQuery } from "./queries";
import { ReplaceDialog } from "./replace-dialog";
import { SecretPanel } from "./secret-panel";

const TONES: Record<Webhook["state"], DotTone> = {
  new: "none",
  works: "good",
  down: "warn",
  paused: "bad",
};

/** طلب تجريبي يمر بكل خطواته الآن، فيرى مبرمجه ماذا يصل */
export function TryIt({ item }: { item: MerchantKey }) {
  const save = useSave(() => send<{ number: string }>(`/keys/${item.id}/try`));
  const hasAddress = useQuery(webhookQuery(item.id)).data != null;
  return (
    <Panel className="grid gap-3 p-5">
      {save.data ? (
        <Notice tone="good">
          <p className="font-semibold">
            وصل الطلب التجريبي <bdi>{save.data.number}</bdi> إلى زبونه
          </p>
          <p>
            {hasAddress ? (
              <>
                أرسلنا إلى سيرفرك كل خطوة منه.{" "}
                <Link href={`/link/${item.id}/log`} className={textLink}>
                  انظر في السجل هل وصلت
                </Link>
              </>
            ) : (
              "مر بكل خطواته. أضف عنوان الإشعارات ثم جرّب ثانية، فتصل سيرفرك كل خطوة."
            )}
          </p>
        </Notice>
      ) : (
        <p>نضيف طلباً تجريبياً ونمرره بكل خطواته، فترى هل يعمل نظامك معنا.</p>
      )}
      <FormError error={save.error} />
      <div>
        <Button variant="gold" busy={save.isPending} onClick={() => save.mutate(undefined)}>
          {save.data ? "جرّب ثانية" : "جرّب الآن"}
        </Button>
      </div>
    </Panel>
  );
}

/** أين يصل نظامه كل تغيير، وهل يستقبله الآن */
export function WebhookPanel({ keyId }: { keyId: number }) {
  const query = useQuery(webhookQuery(keyId));
  const [secret, setSecret] = useState<string>();
  if (secret) {
    return (
      <SecretPanel
        title="سر التوقيع"
        secret={secret}
        use="يتأكد به نظامك أن الإشعار منا. طريقته في دليل المبرمج."
        onDone={() => setSecret(undefined)}
      />
    );
  }
  return (
    <Panel>
      <PanelTitle>الإشعارات</PanelTitle>
      {query.data === undefined ? (
        <ListState query={query} empty={false} emptyText="" />
      ) : (
        <div className="grid gap-4 px-5 pb-5">
          <p className="text-muted">يصل سيرفرك كل تغيير في طلباتك لحظة حدوثه.</p>
          {query.data && <State webhook={query.data} />}
          <Address key={query.data?.url} keyId={keyId} webhook={query.data} onSecret={setSecret} />
          {query.data && <Steps keyId={keyId} webhook={query.data} onSecret={setSecret} />}
        </div>
      )}
    </Panel>
  );
}

const State = ({ webhook }: { webhook: Webhook }) => (
  <p className="flex items-start gap-2.5">
    <span className="pt-2">
      <Dot tone={TONES[webhook.state]} />
    </span>
    <span>
      <b className="font-semibold">{WEBHOOK_STATES[webhook.state]}</b>
      {(webhook.failingSince || webhook.lastOkAt) && (
        <span className="block text-xs text-muted">
          {webhook.failingSince
            ? `منذ ${formatMoment(webhook.failingSince)}، وينتظر ${formatNumber(webhook.waiting)}`
            : webhook.lastOkAt && `آخر ما وصل: ${formatMoment(webhook.lastOkAt)}`}
        </span>
      )}
    </span>
  </p>
);

function Address({
  keyId,
  webhook,
  onSecret,
}: {
  keyId: number;
  webhook: Webhook | null;
  onSecret: (secret: string) => void;
}) {
  const save = useSave((url: string) =>
    send<WebhookSecret>(`/keys/${keyId}/webhook`, { url }, "PUT"),
  );
  return (
    <form
      className="grid gap-3"
      onSubmit={(event) =>
        save.mutate(formObject(event).url?.trim() ?? "", {
          onSuccess: ({ secret }) => secret && onSecret(secret),
        })
      }
    >
      <TextField
        label="العنوان من مبرمجك"
        name="url"
        type="url"
        dir="ltr"
        hint="يبدأ بـhttps"
        required
        defaultValue={webhook?.url}
        error={fieldErrors(save.error).url}
      />
      <FormError error={save.error} />
      <div>
        <Button type="submit" variant="secondary" busy={save.isPending}>
          {webhook ? "احفظ العنوان" : "أضف العنوان"}
        </Button>
      </div>
    </form>
  );
}

function Steps({
  keyId,
  webhook,
  onSecret,
}: {
  keyId: number;
  webhook: Webhook;
  onSecret: (secret: string) => void;
}) {
  const [open, setOpen] = useState<"replace" | "remove">();
  const step = useSave((name: "resume" | "ping") => send(`/keys/${keyId}/webhook/${name}`));
  const replace = useSave((isExposed: boolean) =>
    send<WebhookSecret>(`/keys/${keyId}/webhook/secret`, { isExposed }),
  );
  const isPaused = webhook.state === "paused";
  const close = () => setOpen(undefined);
  return (
    <div className="grid gap-3 border-t border-line pt-4">
      {step.isSuccess && (
        <p role="status" className="text-good">
          {step.variables === "ping"
            ? "أرسلنا تجربة، وتظهر في السجل."
            : "عادت الإشعارات، ونرسل الآن كل ما فاته."}
        </p>
      )}
      {webhook.oldSecretUntil && (
        <p>السر القديم يعمل مع الجديد حتى {formatMoment(webhook.oldSecretUntil)}.</p>
      )}
      <FormError error={step.error} />
      <div className="flex flex-wrap gap-2.5">
        <Button
          variant={isPaused ? "primary" : "secondary"}
          busy={step.isPending}
          onClick={() => step.mutate(isPaused ? "resume" : "ping")}
        >
          {isPaused ? "أعد الإشعارات" : "جرّب الوصول"}
        </Button>
        <Button variant="secondary" onClick={() => setOpen("replace")}>
          سر جديد للتوقيع
        </Button>
        <Button variant="danger" onClick={() => setOpen("remove")}>
          أوقف الإشعارات
        </Button>
      </div>
      {open === "replace" && (
        <ReplaceDialog
          what="السر"
          save={replace}
          onReplace={(isExposed) =>
            replace.mutate(isExposed, {
              onSuccess: ({ secret }) => {
                close();
                if (secret) onSecret(secret);
              },
            })
          }
          onClose={close}
        />
      )}
      {open === "remove" && (
        <SureDialog
          path={`/keys/${keyId}/webhook/remove`}
          title="إيقاف الإشعارات؟"
          description="لا يصل سيرفرك شيء بعد الآن، ويُحذف العنوان وما ينتظر."
          action="أوقفها"
          onClose={close}
        />
      )}
    </div>
  );
}
