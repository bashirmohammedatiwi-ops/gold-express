import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { api, queryString } from "@/lib/api";
import { isoDate } from "@/lib/format";
import { meQuery } from "@/lib/queries";

interface Available {
  courierId: string;
  courierName: string;
  assigned: number;
  load: number;
}
export function useAvailable(day: string, branchId?: number, validLink = true) {
  const account = useQuery(meQuery);
  const me = account.data?.user;
  const branch = me?.branchId;
  const permitted =
    !!me &&
    me.scope === "branch" &&
    !!branch &&
    (!branchId || branchId === branch) &&
    can(me, "couriers.supervise");
  const validDay =
    /^\d{4}-\d\d-\d\d$/.test(day) &&
    day >= isoDate() &&
    Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0, 10) === day;
  const scope = JSON.stringify([
    me?.id,
    account.data?.cover?.id,
    me?.scope,
    me?.regionId,
    branch,
    day,
  ]);
  const query = useQuery({
    queryKey: ["dispatch-available", scope],
    queryFn: ({ signal }) =>
      api<Available[]>(`/dispatch/available${queryString({ branchId: branch, day })}`, { signal }),
    enabled: permitted && validDay && validLink && !account.isError,
    retry: false,
    refetchInterval: 30000,
    refetchOnMount: "always",
  });
  const issue =
    !permitted || account.isError
      ? "الإسناد بالمسح متاح لمشرف التوزيع في فرعه فقط"
      : !validDay
        ? "اختر يوم توزيع صحيحاً من اليوم فما بعد"
        : !validLink
          ? "اختر المندوب أولاً من شاشة التوزيع."
          : null;
  const ready = !issue && query.isSuccess && query.isFetchedAfterMount;
  return {
    issue,
    scope,
    branch,
    validDay,
    rows: ready ? query.data : [],
    ready,
    state: {
      isPending: query.isPending || !query.isFetchedAfterMount,
      error: query.error,
      refetch: query.refetch,
    },
  };
}
