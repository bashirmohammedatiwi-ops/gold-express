import type { AuditList, Branch, Me, Overview, Region, SessionInfo, UserList } from "@dahab/shared";
import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, queryString } from "./api";

export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: () => api<Me>("/auth/me"),
  staleTime: 60_000,
});
export const overviewQuery = queryOptions({
  queryKey: ["overview"],
  queryFn: () => api<Overview>("/overview"),
});
export const branchesQuery = queryOptions({
  queryKey: ["branches"],
  queryFn: () => api<Branch[]>("/branches"),
});
export const regionsQuery = queryOptions({
  queryKey: ["regions"],
  queryFn: () => api<Region[]>("/regions"),
});
export const sessionsQuery = queryOptions({
  queryKey: ["sessions"],
  queryFn: () => api<SessionInfo[]>("/auth/sessions"),
});

type Filters = Record<string, string>;
export const usersQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["users", filters],
    queryFn: ({ pageParam }) =>
      api<UserList>(`/users${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
export const auditQuery = (filters: Filters) =>
  infiniteQueryOptions({
    queryKey: ["audit", filters],
    queryFn: ({ pageParam }) =>
      api<AuditList>(`/audit${queryString({ ...filters, cursor: pageParam })}`),
    initialPageParam: null as number | null,
    getNextPageParam: (page) => page.nextCursor,
  });

/** كل ما داخل اللوحة لا يُعرض قبل تحميل المستخدم، لذلك هو موجود دائماً هنا */
export function useMe(): Me["user"] {
  const { data } = useQuery(meQuery);
  if (!data) throw new Error("useMe is only for screens inside the dashboard");
  return data.user;
}

/** ينفذ التعديل ثم يحدّث كل ما هو معروض */
export function useSave<Input, Output>(save: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: save,
    onSuccess: () => client.invalidateQueries(),
  });
}
