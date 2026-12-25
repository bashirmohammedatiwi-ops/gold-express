"use client";

import {
  CHARGE_EVENTS,
  CHARGE_GROUNDS,
  CHARGE_STAGES,
  CHARGE_STEPS,
  type Charge,
  type ChargeEvent,
  type ChargeStep,
  instalmentCount,
} from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Badge, BigAmount, Button, Lines, More, Notice, WorkPanel } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { chargeQuery } from "@/lib/work-queries";
import { ChargeStepDialog } from "./charge-dialogs";
import { stateOf } from "./charge-state";

/** ما ينتظره الإجراء من صاحب الشاشة، لا ما يستطيعه فقط */
const PRESSING: readonly ChargeStep[] = ["reply", "decide", "review", "agree", "pay", "refund"];

/** إجراء تحميل واحد: على كم، وأين وصل، وما يحق لصاحب الشاشة. isMine إذا كان عليه هو */
export function ChargePanel({ charge, isMine = false }: { charge: Charge; isMine?: boolean }) {
  const [asked, setAsked] = useState<ChargeStep>();
  const { steps, stage, reason } = charge;
  const [first, second, ...others] = steps;
  const button = (step: ChargeStep, size: "main" | "normal", isFirst = false) => (
    <Button
      key={step}
      size={size}
      variant={isFirst && PRESSING.includes(step) ? "gold" : "secondary"}
      onClick={() => setAsked(step)}
    >
      {isMine ? (OWN_WORDS[step] ?? CHARGE_STEPS[step]) : CHARGE_STEPS[step]}
    </Button>
  );
  return (
    <WorkPanel
      actions={
        first && (
          <>
            {button(first, "main", true)}
            {second && button(second, "main")}
          </>
        )
      }
      more={others.length > 0 && others.map((step) => button(step, "normal"))}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Headline charge={charge} isMine={isMine} />
        <Badge tone={stage === "settled" ? "good" : stage === "dropped" ? "neutral" : "warn"}>
          {CHARGE_STAGES[stage]}
        </Badge>
      </div>
      <p className="text-base wrap-anywhere">{reason}</p>
      <Lines items={linesOf(charge)} />
      {charge.deposits > 0 && !isMine && (
        <Notice tone="warn">
          في الإقفال نفسه تسليم أُلغي، ونقده {formatNumber(charge.deposits)} د.ع لم يُحسم. إذا ثبت أنه
          لم يُقبض صغر هذا النقص، فاحسمه أولاً.
        </Notice>
      )}
      <More label="ما حدث في الإجراء">
        <ChargeEvents id={charge.id} />
      </More>
      {asked && (
        <ChargeStepDialog
          step={asked}
          charge={charge}
          isMine={isMine}
          onClose={() => setAsked(undefined)}
        />
      )}
    </WorkPanel>
  );
}

/** الأزرار كما يقرؤها من عليه المبلغ */
const OWN_WORDS: Partial<Record<ChargeStep, string>> = {
  reply: "اكتب ردي",
  object: "أعترض",
  agree: "أوافق على السداد",
};

function Headline({ charge, isMine }: { charge: Charge; isMine: boolean }) {
  const { userName, amount, value, stage, remaining } = charge;
  const who = isMine ? "عليك" : `على ${userName}`;
  if (stage === "refund") {
    return (
      <BigAmount label={`${isMine ? "لك" : `لـ${userName}`} عندنا`}>
        {formatNumber(-remaining)}
      </BigAmount>
    );
  }
  if (stage === "instalments") {
    return <BigAmount label={`بقي ${who}`}>{formatNumber(remaining)}</BigAmount>;
  }
  if (stage === "dropped" || amount === null) {
    return (
      <BigAmount label={`خسارة ${isMine ? "تخصك" : `تخص ${userName}`}`}>
        {formatNumber(value)}
      </BigAmount>
    );
  }
  return <BigAmount label={`المقرر ${who}`}>{formatNumber(amount)}</BigAmount>;
}

function linesOf(charge: Charge): [string, string][] {
  const { ground, value, amount, instalment, monthlyWage, paid, decidedByName, dueAt } = charge;
  const lines: [string, string][] = [
    // لا يثبت شيء عليه قبل القرار
    [amount === null ? "ما نُسب إليه" : "ما ثبت", CHARGE_GROUNDS[ground]],
  ];
  if (amount !== null) lines.push(["الخسارة كلها", formatNumber(value)]);
  if (amount !== null && instalment !== null) {
    lines.push([
      "الأقساط",
      `${formatNumber(instalmentCount(amount, instalment))}، كل شهر ${formatNumber(instalment)}`,
    ]);
  }
  if (monthlyWage !== null) lines.push(["أجره في الشهر", formatNumber(monthlyWage)]);
  if (paid > 0) lines.push(["سدد", formatNumber(paid)]);
  if (dueAt) lines.push(["الموعد", stateOf(charge)]);
  if (decidedByName) lines.push(["قرر", decidedByName]);
  lines.push(["بدأ الإجراء", `${charge.openedByName}، ${formatMoment(charge.openedAt)}`]);
  return lines;
}

/** الأحدث أولاً */
function ChargeEvents({ id }: { id: number }) {
  const events = useQuery(chargeQuery(id)).data?.events ?? [];
  return (
    <ol aria-label="ما حدث في الإجراء" className="divide-y divide-line">
      {events.toReversed().map((event) => (
        <li key={event.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
          <div className="min-w-0">
            <p className="font-semibold">{titleOf(event)}</p>
            <p className="text-xs text-muted">{event.actorName ?? "النظام"}</p>
            {event.note && <p className="mt-1 wrap-anywhere">{event.note}</p>}
          </div>
          <time dateTime={event.at} className="text-xs text-muted">
            {formatMoment(event.at)}
          </time>
        </li>
      ))}
    </ol>
  );
}

const titleOf = ({ kind, amount, paper }: ChargeEvent): string =>
  [CHARGE_EVENTS[kind], amount !== null && formatNumber(amount), paper && `ورقة ${paper}`]
    .filter(Boolean)
    .join("، ");
