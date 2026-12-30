import { type CoverList, can } from "@dahab/shared";
import { infiniteQueryOptions, useQuery } from "@tanstack/react-query";
import { api, queryString } from "@/lib/api";
import { meQuery, useMe } from "@/lib/queries";

export const coversQuery = (filters: Partial<Record<"userId" | "branchId" | "state", string>>) =>
  infiniteQueryOptions({
    queryKey: ["covers", filters],
    queryFn: ({ pageParam }) =>
      api<CoverList>(`/covers${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });

/** من يغطي فرعاً لا يعطي تغطية لغيره */
export function useGivesCovers(): boolean {
  const me = useMe();
  const { data } = useQuery(meQuery);
  return can(me, "users.write") && !data?.cover;
}
