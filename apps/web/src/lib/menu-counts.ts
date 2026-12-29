import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { RARELY, useMe } from "./queries";
import { caseCountsQuery, ticketCountsQuery } from "./work-queries";

/** القائمة في كل شاشة، فتُسأل أقل من الشاشة نفسها */
const EVERY = { refetchInterval: 120_000, staleTime: RARELY };

/** ما ينتظر صاحب الحساب نفسه في كل قسم، بمسار القسم */
export function useMenuCounts(): Partial<Record<string, number>> {
  const me = useMe();
  const cases = useQuery({ ...caseCountsQuery(""), ...EVERY, enabled: can(me, "cases.work") });
  const tickets = useQuery({
    ...ticketCountsQuery(""),
    ...EVERY,
    enabled: can(me, "tickets.work"),
  });
  return { "/cases": cases.data?.views.mine, "/support": tickets.data?.views.mine };
}
