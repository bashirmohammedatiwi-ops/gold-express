import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useTicketScope } from "@/lib/ticket-scope";
import { RARELY, useMe } from "./queries";
import { caseCountsQuery, ticketCountsQuery } from "./work-queries";

/** القائمة في كل شاشة، فتُسأل أقل من الشاشة نفسها */
const EVERY = { refetchInterval: 120_000, staleTime: RARELY };

/** ما ينتظر صاحب الحساب نفسه في كل قسم، بمسار القسم */
export function useMenuCounts(): Partial<Record<string, number>> {
  const me = useMe();
  const maySeeCases = can(me, "cases.work") && can(me, "shipments.read");
  const cases = useQuery({ ...caseCountsQuery(""), ...EVERY, enabled: maySeeCases });
  const ticketScope = useTicketScope();
  const tickets = useQuery({
    ...ticketCountsQuery("", ticketScope),
    ...EVERY,
    enabled: can(me, "tickets.work") && !!ticketScope,
  });
  return {
    "/cases": maySeeCases ? cases.data?.views.mine : undefined,
    "/support": can(me, "tickets.work") && tickets.isSuccess ? tickets.data?.views.mine : undefined,
  };
}
