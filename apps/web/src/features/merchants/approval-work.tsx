"use client";

import {
  type Activation,
  counted,
  type MerchantApprovals,
  OWN_METHOD_LABELS,
  type PayeeRequest,
} from "@dahab/shared";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { PhotoStrip } from "@/components/photo-strip";
import { Lines, Notice, Pick, Picks, textLink, WorkColumns, WorkPanel } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { useChosen } from "@/lib/use-chosen";
import { type AnswerTexts, CallForm } from "./call-form";

const NO_ANSWER = {
  label: "لم يرد",
  outcome: "يبقى هنا، وينزل آخر القائمة ومعه وقت المحاولة",
  action: "سجّل المحاولة",
};
const ABOUT_ACTIVATION: AnswerTexts = {
  confirmed: {
    label: "نعم، حضر وفعّل حسابه بنفسه",
    outcome: "يعمل حسابه كاملاً ويخرج ماله",
    action: "وافق وافتح ماله",
  },
  denied: {
    label: "لا، لم يحضر أو لا يعرف",
    outcome: "يُلغى ما فُعّل، ويبقى ماله موقوفاً",
    action: "ارفض التفعيل",
  },
  no_answer: NO_ANSWER,
};
const ABOUT_PAYEE: AnswerTexts = {
  confirmed: {
    label: "نعم، ذكر المستلم الجديد بنفسه",
    outcome: "يخرج ماله له بعد يوم من طلبه",
    action: "وافق على المستلم",
  },
  denied: {
    label: "لا، لم يطلب هذا",
    outcome: "يبقى المسجل الآن",
    action: "ارفض التغيير",
  },
  no_answer: NO_ANSWER,
};

type Item =
  | { key: string; about: "activation"; it: Activation }
  | { key: string; about: "payee"; it: PayeeRequest };

/** من لم يرد ينزل بعد من لم نتصل به بعد */
const inOrder = ({ activations, payees }: MerchantApprovals): Item[] =>
  [
    ...activations.map((it) => ({ key: `a${it.id}`, about: "activation" as const, it })),
    ...payees.map((it) => ({ key: `p${it.id}`, about: "payee" as const, it })),
  ].sort((one, other) => (one.it.triedAt ?? "").localeCompare(other.it.triedAt ?? ""));

const kindOf = ({ about }: Item) => (about === "activation" ? "تفعيل" : "مستلم المال");
const sinceOf = ({ about, it }: Item) => (about === "activation" ? it.startedAt : it.askedAt);
const triesOf = ({ it: { tries, triedAt } }: Item) =>
  triedAt &&
  `اتصلنا به ${counted(tries, "time", "object")} ولم يرد، آخرها ${formatMoment(triedAt)}`;

/** القائمة ومن نتصل به الآن */
export function ApprovalWork({
  approvals,
  mayDecide,
}: {
  approvals: MerchantApprovals;
  mayDecide: boolean;
}) {
  const items = inOrder(approvals);
  const [picked, setPicked] = useState<string>();
  const has = (key: string) => items.some((item) => item.key === key);
  const chosen = useChosen({
    asked: picked !== undefined && has(picked) ? picked : undefined,
    list: "approvals",
    first: items[0]?.key,
    isGone: (key) => !has(key),
  });
  const open = items.find(({ key }) => key === chosen);
  if (!open) return null;
  return (
    <WorkColumns
      current={open.it.merchantName}
      list={
        <section className="card">
          <Picks label="ينتظرون اتصالنا">
            {items.map((item) => (
              <Pick
                key={item.key}
                tone={item.it.triedAt ? "none" : "warn"}
                title={`${item.it.merchantName}، ${item.it.branchName}`}
                detail={triesOf(item) || formatMoment(sinceOf(item))}
                aside={kindOf(item)}
                chosen={item.key === open.key}
                onPick={() => setPicked(item.key)}
              />
            ))}
          </Picks>
        </section>
      }
    >
      {open.about === "activation" ? (
        <ActivationCall key={open.key} activation={open.it} mayDecide={mayDecide} />
      ) : (
        <PayeeCall key={open.key} request={open.it} mayDecide={mayDecide} />
      )}
    </WorkColumns>
  );
}

function ActivationCall({ activation, mayDecide }: { activation: Activation; mayDecide: boolean }) {
  const { id, phone, contractPhone, phoneChange, photo, startedByName, startedAt } = activation;
  return (
    <WorkPanel head={<Whom item={activation} what="تفعيل حساب" />}>
      {phone !== contractPhone && (
        <Notice tone="bad">
          رقم الحساب غير رقم العقد. سيدخل برقم <bdi dir="ltr">{phone}</bdi>، فاسأله عنه.
        </Notice>
      )}
      {phoneChange && (
        <Notice tone="warn">
          رقم العقد بدّله {phoneChange.byName ?? "موظف"} {formatMoment(phoneChange.at)}. طابقه مع
          ورقة العقد قبل أن تتصل.
        </Notice>
      )}
      <Lines items={[["بدأه في الفرع", `${startedByName}، ${formatMoment(startedAt)}`]]} />
      {photo && <PhotoStrip photos={[photo]} label="الورقة الموقّعة" isPaper />}
      {activation.isMine ? (
        <Notice tone="neutral">عملت عليه أنت، ويوافق غيرك.</Notice>
      ) : (
        mayDecide && <CallForm path={`/activations/${id}/decision`} texts={ABOUT_ACTIVATION} />
      )}
    </WorkPanel>
  );
}

const payeeText = ({ method, receivers }: PayeeRequest["now"]) =>
  `${OWN_METHOD_LABELS[method]}: ${receivers.join("، ") || "لم يسجل أحداً"}`;

const PayeeCall = ({ request, mayDecide }: { request: PayeeRequest; mayDecide: boolean }) => (
  <WorkPanel head={<Whom item={request} what="مستلم مال" />}>
    <Lines
      items={[
        ["الآن", payeeText(request.now)],
        ["يصير", payeeText(request.wanted)],
        ["طلبه", `${request.askedByName}، ${formatMoment(request.askedAt)}`],
      ]}
    />
    <Notice tone="neutral">اسأله من يستلم ماله، ولا تقرأ له الاسم قبل أن يقوله.</Notice>
    {mayDecide && <CallForm path={`/payee-requests/${request.id}/decision`} texts={ABOUT_PAYEE} />}
  </WorkPanel>
);

/** الرقم من العقد وحده، كبير لأنه أول ما يُضغط */
function Whom({
  item: { merchantId, merchantName, contractPhone },
  what,
}: {
  item: { merchantId: number; merchantName: string; contractPhone: string };
  what: ReactNode;
}) {
  return (
    <div className="grid gap-2">
      <h2 className="text-xl font-bold">
        {what}{" "}
        <Link href={`/merchants/${merchantId}`} className={textLink}>
          {merchantName}
        </Link>
      </h2>
      <p>
        <span className="block text-muted">الرقم من العقد</span>
        <a href={`tel:${contractPhone}`} dir="ltr" className="figure text-3xl text-link">
          {contractPhone}
        </a>
      </p>
    </div>
  );
}
