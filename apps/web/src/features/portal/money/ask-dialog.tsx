"use client";

import { counted, type OwnMoney, PAYOUT_METHODS, type PayoutMethod } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { RadioCards } from "@/components/radio-cards";
import {
  AmountField,
  Button,
  CheckLine,
  Dialog,
  FormError,
  fieldErrors,
  Lines,
} from "@/components/ui";
import { useSearchText } from "@/lib/filters";
import { formatMoment, formatMoney } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";
import { useMember } from "../queries";
import { payoutOfferQuery } from "./queries";
import { wayText } from "./withdrawal";

/** يطلب ماله: كم يصله وأين ولمن قبل أن يضغط. الجزء والطريقة لمن يريد غير المعتاد */
export function AskMoney({ money, onClose }: { money: OwnMoney; onClose: () => void }) {
  const isOwner = useMember().job === "owner";
  const [requestId] = useState(() => crypto.randomUUID());
  const [method, setMethod] = useState<PayoutMethod>(money.destination.method);
  const [isPart, setPart] = useState(false);
  const { text, setText, settled } = useSearchText();
  const wanted = Number(settled);
  const offer = useQuery({ ...payoutOfferQuery(wanted), enabled: isPart && wanted > 0 });
  const isEnough = !isPart || (offer.data?.amount ?? 0) >= money.minimum;
  const save = useSave(() =>
    send("/payouts", { requestId, method, amount: isPart ? wanted : null }),
  );
  const errors = fieldErrors(save.error);
  const gets = isPart ? offer.data?.amount : money.available;
  const receivers = money.destination.receivers.join("، أو ");
  return (
    <Dialog title="اطلب مالك" onClose={onClose}>
      <form
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(undefined, { onSuccess: onClose });
        }}
      >
        <p>
          <span className="block text-muted">يصلك</span>
          <span className="figure block text-4xl">
            {gets === undefined ? "…" : formatMoney(gets)}
          </span>
        </p>
        {money.available > money.minimum && (
          <CheckLine checked={isPart} onChange={setPart}>
            أريد جزءاً منه
          </CheckLine>
        )}
        {isPart && (
          <AmountField
            label="كم تريد؟ (د.ع)"
            name="amount"
            min={0}
            required
            value={text}
            onChange={(event) => setText(event.target.value)}
            error={errors.amount ?? offer.error?.message}
            hint={
              offer.data
                ? offerText(offer.data, wanted, money.minimum)
                : `من ${formatMoney(money.minimum)} إلى ${formatMoney(money.available)}`
            }
          />
        )}
        {isOwner && (
          <RadioCards
            title="كيف تستلمه؟"
            name="method"
            options={PAYOUT_METHODS.map((value) => ({
              value,
              label: wayText(value, money.branchName),
            }))}
            chosen={method}
            onChoose={setMethod}
            error={errors.method}
          />
        )}
        <Lines
          items={[
            ...(isOwner ? [] : [["كيف", wayText(method, money.branchName)] as const]),
            ["المستلم", receivers || "من يحضر، باسمه في هويته"],
            ["نرد عليك", `حتى ${formatMoment(money.replyBy)}`],
          ]}
        />
        <FormError error={save.error} />
        <Button
          type="submit"
          variant="gold"
          size="main"
          disabled={!isEnough || (isPart && String(wanted) !== text)}
          busy={save.isPending}
        >
          {gets === undefined ? "اطلبه" : `اطلب ${formatMoney(gets)}`}
        </Button>
      </form>
    </Dialog>
  );
}

/** حق الطلب الواحد لا يُقسم، فقد يصله أقل مما كتب، ويعرفه قبل أن يطلب */
function offerText(
  { amount, lineCount, smallest }: { amount: number; lineCount: number; smallest: number },
  wanted: number,
  minimum: number,
): string {
  if (amount < minimum) return `أقل ما تطلبه ${formatMoney(Math.max(smallest, minimum))}`;
  if (amount === wanted) return "يصلك كما كتبت";
  return `حق الطلب الواحد لا يُقسم، فيصلك ${formatMoney(amount)} عن ${counted(lineCount, "request", "object")} كاملة`;
}
