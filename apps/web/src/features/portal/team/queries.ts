import type { Team, TeamLog } from "@dahab/shared";
import { infiniteQueryOptions, queryOptions } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { own } from "../api";

export const ownTeamQuery = queryOptions({
  queryKey: ["own-team"],
  queryFn: () => own<Team>("/team"),
});
/** memberId غائب: الفريق كله */
export const ownTeamLogQuery = (memberId?: number) =>
  infiniteQueryOptions({
    queryKey: ["own-team-log", memberId],
    queryFn: ({ pageParam }) =>
      own<{ items: TeamLog[]; nextCursor: number | null }>(
        `/team-log${queryString({ memberId, cursor: pageParam })}`,
      ),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });
