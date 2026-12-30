import {
  can,
  isShipmentNumber,
  TICKET_TOPICS,
  TICKET_VIEW_CODES,
  toLatinDigits,
} from "@dahab/shared";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { LIVE, ticketCountsQuery, ticketsQuery } from "@/lib/work-queries";

type Filters = Record<"view" | "branchId" | "topic" | "late" | "number", string>;

export function useTicketList(filters: Filters) {
  const me = useMe();
  const scope = useTicketScope();
  const client = useQueryClient();
  const mayRead = Boolean(scope) && (can(me, "tickets.work") || can(me, "audit.read"));
  const view = TICKET_VIEW_CODES.find((code) => code === filters.view) ?? "open";
  const branchId = toLatinDigits(filters.branchId.trim());
  const number = toLatinDigits(filters.number.trim());
  const topic = filters.topic;
  const late = ["true", "1"].includes(filters.late) ? "true" : "";
  const shown = { view, branchId, number, topic, late };
  // قد يرى الموظف تذكرة سجّلها بنفسه لفرع آخر. يحصر الخادم النتائج وفق صلاحياته.
  const issue = !mayRead
    ? "تعذّر التحقق من صلاحية قراءة التذاكر."
    : (filters.view && filters.view !== view) ||
        (branchId && (!/^[1-9]\d*$/.test(branchId) || Number(branchId) > 2147483647)) ||
        (topic && !Object.hasOwn(TICKET_TOPICS, topic)) ||
        (number && !isShipmentNumber(number)) ||
        (!late && !["", "false", "0"].includes(filters.late)) ||
        (late && view !== "open" && view !== "mine")
      ? "تعذّر تطبيق فلاتر التذاكر. راجع الرابط أو أزل الفلاتر."
      : null;
  const countsEnabled = !issue && !topic && !number && !late;
  const summary = useQuery({ ...ticketCountsQuery(branchId, scope), enabled: countsEnabled });
  const base = ticketsQuery(shown);
  const queryKey = [...base.queryKey, scope];
  const query = useInfiniteQuery({
    ...base,
    queryKey,
    enabled: !issue,
    // لا نعيد تحميل الأرشيف كاملاً كل نصف دقيقة أثناء التصفّح.
    refetchInterval: (q) => ((q.state.data?.pages.length ?? 0) > 1 ? false : LIVE.refetchInterval),
    refetchOnWindowFocus: (q) => (q.state.data?.pages.length ?? 0) <= 1,
  });
  const paged = (query.data?.pages.length ?? 0) > 1;
  const refresh = () => {
    if (!issue && !query.isFetching) void client.resetQueries({ queryKey, exact: true });
  };
  return {
    query,
    view,
    shown,
    issue,
    paged,
    refresh,
    counts: countsEnabled && summary.isSuccess ? summary.data : undefined,
  };
}
