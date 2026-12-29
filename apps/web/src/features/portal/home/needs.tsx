import type { OwnPickupPlace } from "@dahab/shared";
import { counted } from "@dahab/shared";
import { type UseQueryResult, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { PlugZap, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { ButtonLink, Callout } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { ConfirmAsk } from "../handover/confirm-ask";
import { PackingAsk } from "../handover/packing-ask";
import { DecisionAsk } from "../help/decision-ask";
import { ownHelpQuery } from "../help/queries";
import { PartnerAskCard } from "../link/partner-ask";
import { isStopped, ownKeysQuery, stateOf } from "../link/queries";
import { OldBalance } from "../money/old-balance";
import { OpenPayout } from "../money/payout-steps";
import { openingWaits, ownMoneyQuery, ownOpeningQuery } from "../money/queries";
import { AmountAsk } from "../orders/amount-ask";
import { amountAsksQuery, ordersQuery } from "../orders/queries";
import { useCan } from "../queries";
import { handoverWorkQuery, notSentIn } from "../shell/waiting";
import { LateOrder, lateOrdersQuery } from "./late-order";

/** بطاقة واحدة تنتظر كلمته. الأولى وحدها لها الزر الذهبي */
interface Need {
  key: string;
  card: (isFirst: boolean) => ReactNode;
}

/**
 * كل ما ينتظر هذا الموظف الآن، ومن يقف عند الباب قبل غيره. ما ليس من عمله لا يُسأل عنه السيرفر.
 * missing أول ما لم يصل بعد أو تعذر جلبه، فلا يُقال له «لا شيء ينتظرك» ونحن لا نعرف.
 */
export function useNeeds() {
  const isOwner = useCan("account.own");
  const usesMoney = useCan("money.use");
  const handsOver = useCan("shipments.handover");
  const asks = useQuery({ ...amountAsksQuery, enabled: useCan("amount.approve") });
  const work = useQuery({ ...handoverWorkQuery, enabled: handsOver });
  const keys = useQuery({ ...ownKeysQuery, enabled: isOwner });
  const money = useQuery({ ...ownMoneyQuery, enabled: usesMoney });
  const opening = useQuery({ ...ownOpeningQuery, enabled: isOwner });
  const late = useQuery({ ...lateOrdersQuery, enabled: isOwner });
  const help = useQuery({ ...ownHelpQuery, enabled: usesMoney });
  const waiting = useInfiniteQuery({
    ...ordersQuery({ view: "needs" }),
    enabled: useCan("shipments.read"),
  });
  const stopped = money.data?.open;
  const toSend = work.data ? notSentIn(work.data) : [];
  // المندوب عند الباب قبل رواجع لا تستعجل
  const confirms = work.data?.confirms.toSorted((a, b) => a.kind.localeCompare(b.kind)) ?? [];
  const cards: Need[] = [
    ...(asks.data ?? []).map((ask) => ({
      key: `amount-${ask.id}`,
      card: (isFirst: boolean) => <AmountAsk ask={ask} isFirst={isFirst} opensOrder />,
    })),
    ...(work.data?.packing ?? []).map((check) => ({
      key: `packing-${check.id}`,
      card: (isFirst: boolean) => <PackingAsk check={check} isFirst={isFirst} />,
    })),
    ...confirms.map((row) => ({
      key: `handover-${row.id}`,
      card: (isFirst: boolean) => <ConfirmAsk row={row} isFirst={isFirst} />,
    })),
    ...(keys.data?.keys ?? []).filter(isStopped).map((key) => ({
      key: `key-${key.id}`,
      card: (isFirst: boolean) => (
        <Callout
          icon={PlugZap}
          tone="bad"
          title={`الربط «${key.name}» متوقف`}
          detail={`${stateOf(key).text}.`}
          actions={
            <ButtonLink variant={isFirst ? "gold" : "primary"} href={`/link/${key.id}`}>
              افتحه وأصلحه
            </ButtonLink>
          }
        />
      ),
    })),
    ...(money.data && stopped?.ownerBy && isOwner
      ? [{ key: "payout", card: () => <OpenPayout payout={stopped} money={money.data} /> }]
      : []),
    ...(opening.data && openingWaits(opening.data)
      ? [{ key: "opening", card: () => <OldBalance onlyWaiting /> }]
      : []),
    ...(late.data ?? []).map((order) => ({
      key: `late-${order.id}`,
      card: (isFirst: boolean) => <LateOrder order={order} isFirst={isFirst} />,
    })),
    ...(keys.data?.asks ?? []).map((ask) => ({
      key: `partner-${ask.id}`,
      card: () => <PartnerAskCard ask={ask} />,
    })),
    ...(help.data?.decisions ?? []).map((one) => ({
      key: `decision-${one.id}`,
      card: (isFirst: boolean) => <DecisionAsk one={one} isFirst={isFirst} />,
    })),
    ...(toSend.length > 0
      ? [
          {
            key: "to-send",
            card: (isFirst: boolean) => <ToSend places={toSend} isFirst={isFirst} />,
          },
        ]
      : []),
  ];
  const asked = new Set(asks.data?.map(({ number }) => number));
  const queries: Pick<UseQueryResult, "isLoading" | "error" | "refetch">[] = [
    ...[asks, work, keys, money, opening, late, help],
    waiting,
  ];
  return {
    cards,
    /** ما ينتظر جوابه في صفحته، بلا ما ظهرت بطاقته */
    orders: waiting.data?.pages[0]?.items.filter(({ number }) => !asked.has(number)) ?? [],
    hasMore: waiting.hasNextPage,
    missing: queries.find(({ error }) => error) ?? queries.find(({ isLoading }) => isLoading),
  };
}

function ToSend({ places, isFirst }: { places: readonly OwnPickupPlace[]; isFirst: boolean }) {
  const ready = places.reduce((sum, place) => sum + place.ready, 0);
  const unprinted = places.reduce((sum, place) => sum + place.unprinted, 0);
  return (
    <Callout
      icon={Truck}
      title={`عندك ولم يُرسل بعد: ${counted(ready, "request")}`}
      detail={
        unprinted > 0
          ? `بلا ملصق: ${formatNumber(unprinted)}. تطبعها أولاً، ثم تطلب المندوب.`
          : "الملصقات مطبوعة. بقي أن تطلب المندوب."
      }
      actions={
        <ButtonLink variant={isFirst ? "gold" : "primary"} href="/handover">
          جهّزها للمندوب
        </ButtonLink>
      }
    />
  );
}
