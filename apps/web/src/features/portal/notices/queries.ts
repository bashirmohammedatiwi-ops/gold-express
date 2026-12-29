import type { NoticeList } from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { LIVE } from "@/lib/work-queries";
import { own } from "../api";

export const unreadQuery = queryOptions({
  queryKey: ["own-notices", "unread"],
  queryFn: () => own<{ unread: number }>("/notices/unread"),
  ...LIVE,
});
export const noticesQuery = infiniteQueryOptions({
  queryKey: ["own-notices", "list"],
  queryFn: ({ pageParam }) => own<NoticeList>(`/notices${queryString({ cursor: pageParam })}`),
  initialPageParam: null as number | null,
  getNextPageParam: (page) => page.nextCursor,
  ...LIVE,
});
