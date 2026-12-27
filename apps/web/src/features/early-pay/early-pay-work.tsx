"use client";

import {
  EARLY_PAY_PAUSES,
  EARLY_PAY_STATUS_LABELS,
  type EarlyPay,
  type EarlyPayAction,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { BigAmount, Button, Lines, Notice, textLink, WorkPanel } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { merchantEarlyPayQuery } from "@/lib/money-queries";
import { CeilingDialog } from "./ceiling-dialog";
import { Suggestion } from "./suggestion";

/** تاجر واحد «عند التسليم»: سقفه وما استُعمل منه، ورأي النظام، ثم القرار */
export function EarlyPayWork({ item }: { item: EarlyPay }) {
  const merchant = useQuery(merchantEarlyPayQuery(item.merchantId)).data;
  return (
    <WorkPanel
      readFirst
      actions={
        item.actions.length > 0 && (
          <Decisions item={item} isSuitable={merchant?.suggestion.verdict === "suitable"} />
        )
      }
    >
      <BigAmount
        label={
          <Link href={`/merchants/${item.merchantId}/money`} className={textLink}>
            {item.merchantName}، {item.branchName}
          </Link>
        }
      >
        {formatNumber(item.ceiling)}
      </BigAmount>
      {item.pauseReason && (
        <Notice tone="bad">أوقفه النظام: {EARLY_PAY_PAUSES[item.pauseReason]}</Notice>
      )}
      <EarlyPayFacts item={item} />
      {merchant && <Suggestion suggestion={merchant.suggestion} />}
    </WorkPanel>
  );
}

export function EarlyPayFacts({ item }: { item: EarlyPay }) {
  const about: [string, string | null][] = [
    ["الحالة", EARLY_PAY_STATUS_LABELS[item.status]],
    ["المستعمل من سقفه", item.status === "active" ? formatNumber(item.used) : null],
    ["طلبه", `${item.requestedByName}، ${formatMoment(item.requestedAt)}`],
    ["سبب الطلب", item.requestNote],
    [
      "قرره",
      item.decidedByName && item.decidedAt
        ? `${item.decidedByName}، ${formatMoment(item.decidedAt)}`
        : null,
    ],
    ["ملاحظة القرار", item.decisionNote],
    ["ينتهي", item.endsAt && formatMoment(item.endsAt)],
    ["سبب الإنهاء", item.endNote],
  ];
  return <Lines items={about.flatMap(([label, value]) => (value ? [[label, value]] : []))} />;
}

const NOTES = {
  reject: { title: "رفض الطلب", action: "ارفضه", description: "يبقى دفعه بعد وصول المال" },
  resume: { title: "إعادة التشغيل", action: "أعد تشغيله", description: "تأكد أن سبب الإيقاف زال" },
  end: { title: "إنهاء الدفع عند التسليم", action: "أنهِه", description: "يُعلم التاجر أولاً" },
};

function Decisions({ item, isSuitable }: { item: EarlyPay; isSuitable: boolean }) {
  const [asked, setAsked] = useState<EarlyPayAction>();
  const has = (action: EarlyPayAction) => item.actions.includes(action);
  const close = () => setAsked(undefined);
  const path = `/early-pays/${item.id}`;
  return (
    <>
      {has("approve") && (
        // الذهبي لما يراه النظام مناسباً. خلافه مسموح، والعين لا تُدفع إليه
        <Button
          size="main"
          variant={isSuitable ? "gold" : "primary"}
          onClick={() => setAsked("approve")}
        >
          وافق على {formatNumber(item.ceiling)}
        </Button>
      )}
      {has("resume") && (
        <Button size="main" variant="gold" onClick={() => setAsked("resume")}>
          أعد تشغيله
        </Button>
      )}
      {has("reject") && (
        <Button size="main" variant="secondary" onClick={() => setAsked("reject")}>
          ارفض
        </Button>
      )}
      {has("end") && (
        <Button size="main" variant="secondary" onClick={() => setAsked("end")}>
          أنهِه
        </Button>
      )}
      {asked === "approve" && (
        <CeilingDialog
          path={`${path}/approve`}
          title={`دفع ${item.merchantName} عند التسليم`}
          description="يُدفع له ما سلّمه المندوب قبل أن يصل نقده، ضمن هذا السقف"
          ceiling={item.ceiling}
          action="أوافق"
          onClose={close}
        />
      )}
      {asked && asked !== "approve" && (
        <NoteDialog {...NOTES[asked]} path={`${path}/${asked}`} label="السبب" onClose={close} />
      )}
    </>
  );
}
