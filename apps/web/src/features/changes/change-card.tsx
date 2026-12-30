"use client";

import {
  CHANGE_PLACES,
  CHANGE_STATUSES,
  CHANGE_TROUBLES,
  CHANGES,
  OPEN_CHANGES,
  type ShipmentChange,
  TICKET_ASKERS,
} from "@dahab/shared";
import clsx from "clsx";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Button, Dot, type DotTone, FormError, textLink } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate, formatDeadline, formatMoment, formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { AnswerDialog, type AnswerQuestion } from "./change-answer";
import { DecisionDialog } from "./change-decision";

const TONES: Partial<Record<ShipmentChange["status"], DotTone>> = {
  asked: "warn",
  stuck: "bad",
  seen: "good",
  done: "good",
};
const toneOf = ({ status, isLate, trouble }: ShipmentChange): DotTone =>
  status === "waiting" ? (isLate || trouble ? "bad" : "warn") : (TONES[status] ?? "none");

/** ما تغيّر ومن ماذا، وعند من الشحنة، وزرا من يجيب */
export function ChangeCard({
  change,
  linked = false,
}: {
  change: ShipmentChange;
  linked?: boolean;
}) {
  const { number, kind, status, trouble, answerNote, reason } = change;
  return (
    <li className="grid gap-3 py-4 lg:flex lg:flex-wrap lg:items-center lg:gap-x-6">
      <div className="flex min-w-0 gap-3.5 lg:flex-1">
        <span className="pt-2.5">
          <Dot tone={toneOf(change)} />
        </span>
        <div className="grid min-w-0 flex-1 gap-1">
          <div className="flex flex-wrap items-start justify-between gap-x-6">
            <p className="font-semibold">
              {CHANGES[kind]}
              {linked && (
                <>
                  {"، "}
                  <Link href={`/shipments/${number}`} className={textLink}>
                    <bdi dir="ltr">{number}</bdi>
                  </Link>
                </>
              )}
            </p>
            <p className={clsx("text-sm", change.isLate && "font-semibold text-bad")}>
              {stateOf(change)}
            </p>
          </div>
          <ChangeValues {...change} />
          <p className="text-sm text-muted">{whereOf(change)}</p>
          {reason && <p className="text-sm wrap-anywhere">سبب الطلب: {reason}</p>}
          {trouble && (
            <p className="text-sm wrap-anywhere">
              <b>تعذر:</b> {CHANGE_TROUBLES[trouble].label}
            </p>
          )}
          {change.decidedByName && (
            <p className="text-sm wrap-anywhere">
              <b>
                {status === "refused" ? "رفضه" : "قبله"} {change.decidedByName}:
              </b>{" "}
              {change.decisionNote}
            </p>
          )}
          {answerNote && <p className="text-sm wrap-anywhere">{answerNote}</p>}
          {status !== "waiting" && change.answeredByName && change.answeredAt && (
            <p className="text-xs text-muted">
              أجاب {change.answeredByName}، {formatMoment(change.answeredAt)}
            </p>
          )}
        </div>
      </div>
      {change.mayAnswer && <Answers change={change} />}
      {change.mayDecide && <Decision change={change} />}
    </li>
  );
}

export const ChangeCards = ({ label, children }: { label: string; children: ReactNode }) => (
  <ul aria-label={label} className="mx-5 divide-y divide-line pb-2">
    {children}
  </ul>
);

export function ChangeValues({
  kind,
  before,
  after,
}: Pick<ShipmentChange, "kind" | "before" | "after">) {
  if (after === null) return null;
  const shown = (value: string) => {
    if (kind === "date") return formatDate(value);
    return kind === "amount" ? formatMoney(Number(value)) : value;
  };
  const isPhone = kind === "phone" || kind === "phone2";
  return (
    <p className="text-lg wrap-anywhere">
      {before && (
        <>
          <span className="sr-only">كان</span>
          <s className="text-base text-muted">
            <bdi {...(isPhone && { dir: "ltr" })}>{shown(before)}</bdi>
          </s>{" "}
          <span className="sr-only">وصار</span>
        </>
      )}
      <b>
        <bdi {...(isPhone && { dir: "ltr" })}>{shown(after)}</bdi>
      </b>
    </p>
  );
}

function stateOf({ status, dueAt, place, trouble }: ShipmentChange): string {
  if (status !== "waiting") return CHANGE_STATUSES[status];
  if (trouble) return "نبحث عن الشحنة، ويؤكده من يجدها";
  if (dueAt) return formatDeadline(dueAt, "تأخر التأكيد");
  return place === "road" ? "يُؤكد عند وصولها" : "يُؤكد عندما يبدأ يومه";
}

export const isOpenChange = ({ status }: ShipmentChange): boolean =>
  (OPEN_CHANGES as readonly ShipmentChange["status"][]).includes(status);

const whereOf = (change: ShipmentChange): string =>
  [
    `طلبه ${TICKET_ASKERS[change.asker]} ${formatMoment(change.askedAt)}`,
    change.isByAssistant && "كتبه عبر المساعد",
    change.asker === "merchant" ? change.merchantName : change.recipientName,
    isOpenChange(change) &&
      [CHANGE_PLACES[change.place], change.holderName ?? change.branchName].join("، "),
  ]
    .filter(Boolean)
    .join("، ");

function Decision({ change }: { change: ShipmentChange }) {
  const [accept, setAccept] = useState<boolean>();
  return (
    <div className="flex flex-wrap gap-2.5 ps-7 lg:ps-0">
      <Button variant="secondary" onClick={() => setAccept(true)}>
        اقبله
      </Button>
      <Button variant="secondary" onClick={() => setAccept(false)}>
        لا يُقبل
      </Button>
      {accept !== undefined && (
        <DecisionDialog change={change} accept={accept} onClose={() => setAccept(undefined)} />
      )}
    </div>
  );
}

function Answers({ change }: { change: ShipmentChange }) {
  const [asked, setAsked] = useState<AnswerQuestion>();
  const save = useSave(() =>
    api(`/changes/${change.id}/answer`, { method: "POST", body: { trouble: null, note: null } }),
  );
  const isSelf = change.mayAnswer === "self";
  const isStuck = change.status === "stuck";
  return (
    <>
      <div className="flex flex-wrap gap-2.5 ps-7 lg:ps-0">
        <Button
          variant="secondary"
          busy={save.isPending}
          onClick={() => (isSelf ? save.mutate(undefined) : setAsked("seen"))}
        >
          {isSelf ? "شاهدت التغيير" : isStuck ? "وصل الجواب" : "أكده في مكالمة"}
        </Button>
        {!isStuck && (
          <Button variant="secondary" onClick={() => setAsked("trouble")}>
            تعذر
          </Button>
        )}
      </div>
      <FormError error={save.error} />
      {asked && (
        <AnswerDialog change={change} question={asked} onClose={() => setAsked(undefined)} />
      )}
    </>
  );
}
