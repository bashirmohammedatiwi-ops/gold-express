import { can } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { caseQuery } from "@/lib/work-queries";

/** الملف نفسه يُفتح من القضايا والتعويضات وبالرابط المباشر. */
export function useCaseDetail(id: number) {
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && can(me, "shipments.read");
  const query = useQuery({ ...caseQuery(id, scope, me.id), enabled });
  const item = enabled && query.isSuccess ? query.data : undefined;
  return { query, item, enabled, scope };
}
