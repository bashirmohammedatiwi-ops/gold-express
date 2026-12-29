import { inOrderWords, OWN_COMPENSATION_REASONS, type OwnCompensation } from "@dahab/shared";
import { Scale } from "lucide-react";
import { ButtonLink, Callout } from "@/components/ui";
import { formatMoment, formatMoney } from "@/lib/format";

/** تعويض قررناه وينتظر كلمته */
export const DecisionAsk = ({ one, isFirst }: { one: OwnCompensation; isFirst: boolean }) => (
  <Callout
    icon={Scale}
    title={
      one.state === "found"
        ? "وجدنا طلبك الضائع. هل تريده؟"
        : `تعويضك${one.amount === null ? "" : ` ${formatMoney(one.amount)}`}. هل تقبله؟`
    }
    detail={[
      one.recipientName ?? one.number,
      inOrderWords(OWN_COMPENSATION_REASONS[one.reason]),
      one.answerBy && `الرد حتى ${formatMoment(one.answerBy)}`,
    ]
      .filter(Boolean)
      .join("، ")}
    actions={
      <ButtonLink variant={isFirst ? "gold" : "primary"} href={`/help/compensations/${one.id}`}>
        افتحه
      </ButtonLink>
    }
  />
);
