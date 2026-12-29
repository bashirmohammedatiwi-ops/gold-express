import type {
  DuePlace,
  OwnDueList,
  OwnMoney,
  OwnOpeningPage,
  OwnPayout,
  OwnPayoutList,
  PayoutOffer,
} from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { LIVE } from "@/lib/work-queries";
import { own } from "../api";

export const ownMoneyQuery = queryOptions({
  queryKey: ["own-money"],
  queryFn: () => own<OwnMoney>("/money"),
  ...LIVE,
});

/** أسطر المال طلباً طلباً: في مكان من الرصيد، أو في كشف، أو من النظام القديم */
export type DueFilter =
  { place?: DuePlace | undefined } | { payoutId: number } | { kind: "opening" };
/** of: ماله هو، أو مال واحد من تجاره إذا كان شريكاً */
export const ownDuesQuery = (filter: DueFilter, of = "") =>
  infiniteQueryOptions({
    queryKey: ["own-dues", of, filter],
    queryFn: ({ pageParam }) =>
      own<OwnDueList>(`${of}/dues${queryString({ ...filter, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });

export const ownPayoutsQuery = infiniteQueryOptions({
  queryKey: ["own-payouts"],
  queryFn: ({ pageParam }) => own<OwnPayoutList>(`/payouts${queryString({ cursor: pageParam })}`),
  initialPageParam: null as number | null,
  getNextPageParam: (page) => page.nextCursor,
});
export const ownPayoutQuery = (id: number) =>
  queryOptions({ queryKey: ["own-payout", id], queryFn: () => own<OwnPayout>(`/payouts/${id}`) });

export const payoutOfferQuery = (amount: number) =>
  queryOptions({
    queryKey: ["payout-offer", amount],
    queryFn: () => own<PayoutOffer>(`/payout-offer${queryString({ amount })}`),
    enabled: amount > 0,
    retry: false,
  });

/** رصيده من النظام القديم، لصاحب الحساب وحده */
export const ownOpeningQuery = queryOptions({
  queryKey: ["own-opening"],
  queryFn: () => own<OwnOpeningPage>("/opening"),
});
/** لم يجب عنه بعد، أو فيه تصحيح ينتظر موافقته */
export const openingWaits = ({ statement, requests }: OwnOpeningPage): boolean =>
  requests.length > 0 || (statement !== null && statement.answer === null);
