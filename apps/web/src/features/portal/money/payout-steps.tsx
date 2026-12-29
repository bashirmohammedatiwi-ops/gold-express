"use client";

import type { OwnMoney, OwnPayout } from "@dahab/shared";
import { HandCoins } from "lucide-react";
import Link from "next/link";
import { StepsLine } from "@/components/steps-line";
import { Button, Callout, FormError, Panel, PanelTitle, textLink } from "@/components/ui";
import { formatMoment, formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { wayText } from "./withdrawal";

/** أين وصل ما طلبه. ما أوقفناه ينتظر كلمة صاحب الحساب، فلا يدفعه لون إلى أحد الزرين */
export function OpenPayout({ payout, money }: { payout: OwnPayout; money: OwnMoney }) {
  const save = useSave((step: "cancel" | "confirm") => send(`/payouts/${payout.id}/${step}`));
  const receivers = money.destination.receivers.join("، أو ");
  if (payout.ownerBy) {
    return (
      <Callout
        icon={HandCoins}
        tone="bad"
        title={`أوقفنا طلب ${formatMoney(payout.amount)}`}
        detail={
          <>
            <p>
              طلبه {payout.askedByName}، ولم تعد له صلاحية المال. لا يُدفع حتى يؤكده صاحب الحساب قبل{" "}
              {formatMoment(payout.ownerBy)}، وبعدها يُلغى وحده ويعود المبلغ إليك.
            </p>
            {receivers && <p>المستلم: {receivers}</p>}
            <FormError error={save.error} />
          </>
        }
        actions={
          payout.mayConfirm && (
            <>
              <Button
                variant="secondary"
                busy={save.isPending}
                onClick={() => save.mutate("confirm")}
              >
                أؤكده
              </Button>
              <Button
                variant="danger"
                disabled={save.isPending}
                onClick={() => save.mutate("cancel")}
              >
                ألغه
              </Button>
            </>
          )
        }
      />
    );
  }
  const at = payout.status === "approved" || payout.status === "out" ? 2 : 1;
  const stateAt = (index: number) => (index < at ? "done" : index === at ? "now" : "next");
  return (
    <Panel waiting>
      <PanelTitle
        aside={
          <Link href={`/money/payouts/${payout.id}`} className={textLink}>
            الكشف {payout.id}
          </Link>
        }
      >
        طلبت {formatMoney(payout.amount)}
      </PanelTitle>
      <div className="grid gap-4 px-5 pb-5">
        <StepsLine
          label="أين وصل طلب المال"
          steps={[
            {
              label: payout.askedByName ? "وصل طلبك" : "أعددناه لك",
              note: formatMoment(payout.at),
              state: stateAt(0),
            },
            {
              label: at > 1 ? "وافقنا" : "يراجعه الفرع",
              state: stateAt(1),
            },
            {
              label: payout.status === "out" ? "خرج إليك" : "تستلمه",
              state: stateAt(2),
            },
          ]}
        />
        <p>
          {at === 1 && payout.replyBy && `نرد عليك حتى ${formatMoment(payout.replyBy)}. `}
          {wayText(payout.method, money.branchName)}
          {receivers ? `، باسم ${receivers}` : "، لمن يحضر باسمه في هويته"}.
        </p>
        <FormError error={save.error} />
        {payout.mayCancel && (
          <div>
            <Button variant="quiet" busy={save.isPending} onClick={() => save.mutate("cancel")}>
              ألغِ طلب المال
            </Button>
          </div>
        )}
      </div>
    </Panel>
  );
}
