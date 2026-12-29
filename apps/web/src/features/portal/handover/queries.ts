import type { HandoverKind, OwnHandover, OwnHandoverList } from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { own } from "../api";

/** المندوب واقف أمامه، فلا ينتظر نصف دقيقة ليرى العدد */
const WHILE_STANDING = 5_000;

export const ownHandoverQuery = (id: number) =>
  queryOptions({
    queryKey: ["own-handover", id],
    queryFn: () => own<OwnHandover>(`/handovers/${id}`),
    refetchInterval: ({ state }) =>
      state.data?.status === "done" || state.data?.status === "cancelled" ? false : WHILE_STANDING,
  });

export const ownHandoversQuery = (kind: HandoverKind) =>
  infiniteQueryOptions({
    queryKey: ["own-handovers", kind],
    queryFn: ({ pageParam }) =>
      own<OwnHandoverList>(`/handovers${queryString({ kind, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });
