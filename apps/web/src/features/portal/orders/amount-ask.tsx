"use client";

import { inOrderWords, type OwnAmountAnswer, type OwnAmountAsk } from "@dahab/shared";
import { Banknote } from "lucide-react";
import Link from "next/link";
import { Button, Callout, FormError, textLink } from "@/components/ui";
import { formatDeadline, formatMoney, formatNumber } from "@/lib/format";
import { useSave } from "@/lib/queries";
import { send } from "../api";

/** ما يقرره، قبل اسم الزبون */
const titleOf = ({ back, before, after }: OwnAmountAsk): string =>
  back ? "يأخذ قسماً ويرجع الباقي" : after > before ? "المبلغ يزيد" : "الزبون يدفع أقل";

/** المندوب واقف عند الزبون وينتظر. ما فوق حد الموظف يذهب إلى صاحب الحساب */
export function AmountAsk({
  ask,
  isFirst,
  opensOrder = false,
}: {
  ask: OwnAmountAsk;
  /** الزر الذهبي للأول وحده */
  isFirst: boolean;
  opensOrder?: boolean;
}) {
  const save = useSave((answer: OwnAmountAnswer) => send(`/amounts/${ask.id}/answer`, { answer }));
  const name = ask.recipientName ?? ask.number;
  return (
    <Callout
      icon={Banknote}
      title={
        <>
          {titleOf(ask)}: <span className="whitespace-nowrap">{formatMoney(ask.after)}</span>
          {ask.after !== ask.before && (
            <span className="ms-2 text-base font-normal whitespace-nowrap text-muted">
              بدل {formatNumber(ask.before)}
            </span>
          )}
        </>
      }
      detail={
        <>
          <p>
            {opensOrder ? (
              <Link href={`/orders/${ask.number}`} className={textLink}>
                {name}
              </Link>
            ) : (
              name
            )}
            {ask.description && `، ${ask.description}`}
            {ask.dueAt && <b className="text-gold-text"> · {formatDeadline(ask.dueAt)}</b>}
          </p>
          <p>{inOrderWords(ask.text)}</p>
          {ask.back && <p className="font-semibold">يرجع إليك {ask.back}</p>}
          {ask.net !== null && (
            <p>
              {ask.net < 0
                ? `أجرة التوصيل أكبر منه بـ${formatNumber(-ask.net)}، وتُحسب عليك`
                : `الصافي لك ${formatMoney(ask.net)}`}
            </p>
          )}
          {ask.overLimit && <p className="text-bad">{inOrderWords(ask.overLimit)}</p>}
          <FormError error={save.error} />
        </>
      }
      actions={
        <>
          <Button
            variant={isFirst ? "gold" : "primary"}
            busy={save.isPending}
            onClick={() => save.mutate(ask.overLimit ? "to_owner" : "approve")}
          >
            {ask.overLimit ? `أرسلها إلى ${ask.ownerName}` : "أوافق"}
          </Button>
          <Button
            variant="secondary"
            disabled={save.isPending}
            onClick={() => save.mutate("refuse")}
          >
            أرفض
          </Button>
        </>
      }
    />
  );
}
