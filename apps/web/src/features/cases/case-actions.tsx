"use client";

import {
  CASE_DECISION_LABELS,
  CASE_STEPS,
  type CaseDetail,
  type CaseEventKind,
  type CaseStep,
  can,
  onlyReads,
  problemOf,
} from "@dahab/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button, FormError } from "@/components/ui";
import { OpenChargeDialog } from "@/features/charges/open-charge-dialog";
import { ProposeDialog } from "@/features/compensations/propose-dialog";
import { api, RequestError } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { CloseDialog, DecideDialog, StepDialog } from "./case-dialogs";
import { LateCashDialog } from "./late-cash-dialog";

export type DraftStep = "wait" | "note" | "resume" | "ask_decision" | "assign";
type Asked = Exclude<CaseStep, "take" | DraftStep> | "decide" | "propose" | "charge" | "late_cash";
type Action = Asked | "take" | DraftStep;

/** بعدها صار للقضية جواب، فإغلاقها هو الأقرب */
const ANSWERED: readonly CaseEventKind[] = ["resume", "waited_long", "decided"];

/** الأقرب إلى الحل أولاً: أول المتاح زر ذهبي، والثاني بجانبه، والبقية عند الطلب */
function actionsOf(item: CaseDetail, me: ReturnType<typeof useMe>) {
  const { steps, decisions, canPropose, isMine, ownerName, kind } = item;
  // قبل أن يُسأل أحد، السؤال جواب مساوٍ للإغلاق
  const isUnasked = item.events.every((event) => !ANSWERED.includes(event.kind));
  const has = (step: CaseStep) => steps.includes(step);
  const ordered: [Action, boolean][] = [
    ["decide", decisions.length > 0],
    ["charge", item.chargeable !== null && item.closedAt === null],
    ["take", has("take") && ownerName === null],
    ["resume", has("resume")],
    ["propose", canPropose && isMine],
    ["wait", has("wait") && isUnasked],
    ["close", has("close")],
    ["ask_decision", has("ask_decision")],
    ["propose", canPropose && !isMine],
    ["reopen", has("reopen")],
    ["take", has("take") && ownerName !== null],
    ["wait", has("wait") && !isUnasked],
    ["assign", has("assign")],
    ["note", has("note")],
    // بعد إغلاقها ممكنان، لا منتظران
    ["charge", item.chargeable !== null && item.closedAt !== null],
    ["late_cash", item.lateCash !== null],
  ];
  const actions = ordered
    .filter(([action, allowed]) => {
      if (!allowed || onlyReads(me)) return false;
      switch (action) {
        case "decide":
          return can(me, "differences.decide") || can(me, "cash.receive");
        case "propose":
          return can(me, "compensations.propose");
        case "charge":
          return can(me, "differences.decide");
        case "late_cash":
          return can(me, "cash.receive");
        default:
          return can(me, "cases.work");
      }
    })
    .map(([action]) => action);
  const isOpen = item.closedAt === null;
  const isWaitingForMe = isOpen && (isMine || decisions.length > 0 || ownerName === null);
  // إغلاق ما قد يُعوّض تاجره ليس الجواب الأول
  const isPlain = actions[0] !== "close" || !problemOf(kind).compensates;
  // نسأل أم نغلق؟ ومن يتحمله: الشركة أم موظف؟ جوابان متساويان، فلا يُلوَّن أحدهما
  const isEven =
    (actions[0] === "decide" && actions[1] === "charge") ||
    (actions[0] === "wait" && actions[1] === "close");
  return { actions, isGold: isWaitingForMe && isPlain && !isEven };
}

/** أزرار القضية: زران لأسفل البطاقة، والبقية عند الطلب، والنافذة المفتوحة منها. isSecond: كلها عند الطلب */
export function useCaseActions(
  item: CaseDetail,
  {
    withGold,
    isSecond,
    onDraft,
  }: { withGold: boolean; isSecond: boolean; onDraft: (step: DraftStep) => void },
) {
  const [asked, setAsked] = useState<Asked>();
  const me = useMe();
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["case", item.id] }),
      client.invalidateQueries({ queryKey: ["cases"] }),
      client.invalidateQueries({ queryKey: ["overview"] }),
    ]);
  const take = useMutation({
    retry: false,
    mutationFn: () =>
      api(`/cases/${item.id}/steps`, {
        method: "POST",
        body: {
          step: "take",
          expectedUserId: me.id,
          expectedEventId: item.events.at(-1)?.id ?? null,
          expectedIsMine: item.isMine,
        },
      }),
    onSuccess: refresh,
    onError: async (error) => {
      if (error instanceof RequestError && [403, 404, 409].includes(error.status)) await refresh();
    },
  });
  const { actions, isGold } = actionsOf(item, me);
  const [first, second] = isSecond ? [] : actions;
  const others = isSecond ? actions : actions.slice(2);
  const button = (action: Action, size: "main" | "normal", isMain = false) => (
    <Button
      key={action}
      size={size}
      variant={isMain ? "gold" : "secondary"}
      busy={take.isPending}
      onClick={() => {
        switch (action) {
          case "take":
            take.mutate(undefined);
            break;
          case "assign":
          case "note":
          case "wait":
          case "resume":
          case "ask_decision":
            onDraft(action);
            break;
          default:
            setAsked(action);
        }
      }}
    >
      {labelOf(action, item)}
    </Button>
  );
  return {
    main: first && (
      <>
        <FormError error={take.error} />
        {button(first, "main", withGold && isGold)}
        {second && button(second, "main")}
      </>
    ),
    more: others.length > 0 && (
      <>
        {others.map((action) => button(action, "normal"))}
        {isSecond && <FormError error={take.error} />}
      </>
    ),
    dialog: asked && actions.includes(asked) && (
      <Asking action={asked} item={item} onClose={() => setAsked(undefined)} />
    ),
  };
}

function labelOf(action: Action, { decisions }: CaseDetail): string {
  if (action === "propose") return "اقترح تعويضاً";
  if (action === "charge") return "اقترح خصماً على موظف";
  if (action === "late_cash") return "وصل نقدها";
  if (action !== "decide") return CASE_STEPS[action];
  const [only, ...more] = decisions;
  return only && more.length === 0 ? CASE_DECISION_LABELS[only] : "قرّر";
}

function Asking({ action, ...props }: { action: Asked; item: CaseDetail; onClose: () => void }) {
  switch (action) {
    case "decide":
      return <DecideDialog {...props} />;
    case "propose":
      return <ProposeDialog {...props} />;
    case "charge":
      return <OpenChargeDialog {...props} />;
    case "late_cash":
      return <LateCashDialog {...props} />;

    case "close":
      return <CloseDialog {...props} />;
    default:
      return <StepDialog {...props} step={action} />;
  }
}
