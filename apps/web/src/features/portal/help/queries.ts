import type {
  OwnCompensation,
  OwnCompensationList,
  OwnHelp,
  OwnTicket,
  OwnTicketList,
} from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { LIVE } from "@/lib/work-queries";
import { own } from "../api";

/** رقم فرعه ودوامه، وما ينتظر جوابه من التعويضات */
export const ownHelpQuery = queryOptions({
  queryKey: ["own-help"],
  queryFn: () => own<OwnHelp>("/help"),
  ...LIVE,
});
export const ownTicketsQuery = infiniteQueryOptions({
  queryKey: ["own-tickets"],
  queryFn: ({ pageParam }) => own<OwnTicketList>(`/tickets${queryString({ cursor: pageParam })}`),
  initialPageParam: null as number | null,
  getNextPageParam: (page) => page.nextCursor,
  ...LIVE,
});
export const ownTicketQuery = (id: number) =>
  queryOptions({
    queryKey: ["own-ticket", id],
    queryFn: () => own<OwnTicket>(`/tickets/${id}`),
    ...LIVE,
  });
export const ownCompensationsQuery = infiniteQueryOptions({
  queryKey: ["own-compensations"],
  queryFn: ({ pageParam }) =>
    own<OwnCompensationList>(`/compensations${queryString({ cursor: pageParam })}`),
  initialPageParam: null as number | null,
  getNextPageParam: (page) => page.nextCursor,
});
export const ownCompensationQuery = (id: number) =>
  queryOptions({
    queryKey: ["own-compensation", id],
    queryFn: () => own<OwnCompensation>(`/compensations/${id}`),
  });
