"use client";

import {
  inOrderWords,
  KEY_MODE_LABELS,
  KEY_POWER_LABELS,
  KEY_WORKS,
  type MerchantKey,
  type NewKey,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { Ban, History, LinkIcon, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Facts } from "@/components/facts";
import {
  Button,
  ButtonLink,
  FormError,
  fieldErrors,
  ListState,
  Notice,
  Panel,
  PanelTitle,
  StateNote,
} from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { OwnerCodeField, useOwnerCode } from "../owner-code";
import { PortalPage } from "../shell/page";
import { SureDialog } from "../shell/sure-dialog";
import { PartnerCan } from "./partner-ask";
import { ownKeysQuery, stateOf } from "./queries";
import { ReplaceDialog } from "./replace-dialog";
import { SecretPanel } from "./secret-panel";
import { TryIt, WebhookPanel } from "./webhook-panel";

const BACK = { href: "/link", label: "الربط" };

export function OneKeyPage({ id }: { id: number }) {
  const query = useQuery(ownKeysQuery);
  const key = query.data?.keys.find((one) => one.id === id);
  if (key) return key.isPartner ? <PartnerPage item={key} /> : <KeyPage item={key} />;
  return (
    <PortalPage narrow title="مفتاح" back={BACK}>
      <Panel>
        {query.data ? (
          <StateNote icon={Ban} title="هذا المفتاح متوقف" detail="لا يعمل ما يُوقف منها ثانية." />
        ) : (
          <ListState query={query} empty={false} emptyText="" />
        )}
      </Panel>
    </PortalPage>
  );
}

/** أوقفناه لاستعمال غريب. لا يعود حتى يقول صاحبه إنه هو */
function Paused({ item, isHis }: { item: MerchantKey; isHis: string }) {
  const save = useSave(() => send(`/keys/${item.id}/resume`));
  if (!item.pausedAt) return null;
  return (
    <Notice tone="bad">
      <div className="grid gap-3">
        <p>
          أرسل أكثر من المعتاد بكثير، فأوقفناه {formatMoment(item.pausedAt)} حتى تتأكد. {isHis}
        </p>
        <FormError error={save.error} />
        <div>
          <Button variant="gold" busy={save.isPending} onClick={() => save.mutate(undefined)}>
            أعده للعمل
          </Button>
        </div>
      </div>
    </Notice>
  );
}

function KeyPage({ item }: { item: MerchantKey }) {
  const [secret, setSecret] = useState<{ value: string; isExposed: boolean }>();
  return (
    <PortalPage
      narrow
      title={item.name}
      description={
        <>
          {KEY_MODE_LABELS[item.mode]}، ينتهي بـ<bdi dir="ltr">{item.tail}</bdi>
        </>
      }
      back={BACK}
    >
      {secret && (
        <SecretPanel
          title="المفتاح الجديد"
          secret={secret.value}
          use={
            secret.isExposed
              ? "ضعه في نظامك الآن. القديم انتهى، ونظامك متوقف حتى تضعه."
              : "ضعه في نظامك مكان القديم. القديم يعمل معه 24 ساعة ثم ينتهي وحده."
          }
          onDone={() => setSecret(undefined)}
        />
      )}
      <Paused item={item} isHis="إذا لم تكن أنت فبدّله واختر «عرفه غيري»." />
      {item.mode === "test" && !item.pausedAt && <TryIt item={item} />}
      <About item={item} />
      <WebhookPanel keyId={item.id} />
      <Manage
        item={item}
        onReplaced={({ secret: value }, isExposed) => setSecret({ value, isExposed })}
      />
    </PortalPage>
  );
}

function About({ item }: { item: MerchantKey }) {
  const { work, powers, stores, addresses, oldWorksUntil } = item;
  const endOld = useSave(() => send(`/keys/${item.id}/end-old`));
  const extra = powers.filter((power) =>
    (KEY_WORKS[work].optional as readonly string[]).includes(power),
  );
  return (
    <Panel>
      <Facts
        items={[
          ["حاله", stateOf(item).text],
          [
            "عمله",
            <>
              {KEY_WORKS[work].label}
              <span className="block text-xs font-normal text-muted">
                {[
                  inOrderWords(KEY_WORKS[work].text),
                  ...extra.map((one) => KEY_POWER_LABELS[one]),
                ].join("، ")}
              </span>
            </>,
          ],
          ["المتاجر", stores?.map(({ name }) => name).join("، ") ?? "كل المتاجر"],
          [
            "يعمل من",
            addresses.length > 0 ? (
              <bdi key="addresses" dir="ltr">
                {addresses.join(", ")}
              </bdi>
            ) : (
              "أي سيرفر"
            ),
          ],
        ]}
      />
      {oldWorksUntil && (
        <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3">
          <p className="flex-1">المفتاح القديم يعمل حتى {formatMoment(oldWorksUntil)}.</p>
          <Button variant="quiet" busy={endOld.isPending} onClick={() => endOld.mutate(undefined)}>
            أنهِ القديم الآن
          </Button>
          <FormError error={endOld.error} />
        </div>
      )}
    </Panel>
  );
}

function Manage({
  item,
  onReplaced,
}: {
  item: MerchantKey;
  onReplaced: (made: NewKey, isExposed: boolean) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"replace" | "stop">();
  const code = useOwnerCode();
  const replace = useSave((body: object) => send<NewKey>(`/keys/${item.id}/replace`, body));
  const close = () => setOpen(undefined);
  return (
    <Panel>
      <PanelTitle>المفتاح</PanelTitle>
      <div className="flex flex-wrap gap-2.5 px-5 pb-5">
        {item.work === "store" && (
          <ButtonLink href={`/link/${item.id}/intake`}>
            <LinkIcon aria-hidden className="size-5" />
            نظامك لا يعرف واجهتنا؟
          </ButtonLink>
        )}
        <ButtonLink href={`/link/${item.id}/log`}>
          <History aria-hidden className="size-5" />
          السجل
        </ButtonLink>
        <Button variant="secondary" onClick={() => setOpen("replace")}>
          <RefreshCw aria-hidden className="size-5" />
          بدّل المفتاح
        </Button>
        <Button variant="danger" onClick={() => setOpen("stop")}>
          أوقف المفتاح
        </Button>
      </div>
      {open === "replace" && (
        <ReplaceDialog
          what="المفتاح"
          save={{
            error: code.error ?? replace.error,
            isPending: code.isPending || replace.isPending,
          }}
          onReplace={(isExposed, typed) => {
            if (item.mode === "live" && !code.data) return code.mutate();
            replace.mutate(
              { isExposed, ...(typed && { code: typed }) },
              {
                onSuccess: (made) => {
                  close();
                  code.reset();
                  onReplaced(made, isExposed);
                },
              },
            );
          }}
          onClose={close}
        >
          {code.data && <OwnerCodeField sent={code.data} error={fieldErrors(replace.error).code} />}
        </ReplaceDialog>
      )}
      {open === "stop" && (
        <SureDialog
          path={`/keys/${item.id}/stop`}
          title={`إيقاف مفتاح ${item.name}؟`}
          description="يتوقف نظامك عن العمل معنا الآن، ولا يعود هذا المفتاح. طلباته تكمل طريقها."
          action="أوقفه"
          onDone={() => router.replace(BACK.href)}
          onClose={close}
        />
      )}
    </Panel>
  );
}

/** الشريك بعد الموافقة. مفتاحه وإعداداته في نظامه، ولصاحب الحساب أن يخرج منه */
function PartnerPage({ item }: { item: MerchantKey }) {
  const router = useRouter();
  const [isLeaving, setLeaving] = useState(false);
  return (
    <PortalPage
      narrow
      title={item.name}
      description={`شريك يعمل باسمك منذ ${formatMoment(item.createdAt)}`}
      back={BACK}
    >
      <Paused item={item} isHis="إذا لم تكن طلباتك فاخرج منه." />
      <Panel className="grid gap-5 p-5">
        <PartnerCan />
        <div>
          <Button variant="danger" onClick={() => setLeaving(true)}>
            اخرج منه
          </Button>
        </div>
      </Panel>
      {isLeaving && (
        <SureDialog
          path={`/keys/${item.id}/stop`}
          title={`الخروج من ${item.name}؟`}
          description={`لا يرسل باسمك ولا يرى طلباتك بعد الآن. حسابك يبقى لك، وطلباتك الجارية تكمل طريقها.${
            item.takesMoney ? "" : " ومالك يخرج لك كما كان."
          }`}
          action="اخرج منه"
          onDone={() => router.replace(BACK.href)}
          onClose={() => setLeaving(false)}
        >
          {item.takesMoney && (
            <Notice tone="warn">
              مالك يستلمه {item.name} حسب اتفاقنا معه، ويبقى كذلك بعد خروجك حتى تفصله الإدارة.
              سنخبرها بخروجك، وتستطيع أن تتصل بفرعك.
            </Notice>
          )}
        </SureDialog>
      )}
    </PortalPage>
  );
}
