import type { OwnHandoverWork } from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { LIVE } from "@/lib/work-queries";
import { useCan } from "../queries";

/** ما بين التاجر والمندوب الآن. يتجدد وحده، فالمندوب يعدّ وهو واقف */
export const handoverWorkQuery = queryOptions({
  queryKey: ["handover-work"],
  queryFn: () => api<OwnHandoverWork>("/merchant-app/handover-work"),
  ...LIVE,
});

/** طلبات عنده لم يُطلب لها مندوب بعد، وكشوف تنتظر تأكيده. الشارة تعدّ ما عليه هو */
export const handoverWaits = ({ places, confirms, packing }: OwnHandoverWork): number =>
  confirms.length +
  packing.length +
  places.reduce((sum, { ready, pickup }) => sum + (pickup ? 0 : ready), 0);

/** العدد الذهبي بجانب كل قسم في القائمة */
export function useWaiting(): Partial<Record<string, number>> {
  const work = useQuery({ ...handoverWorkQuery, enabled: useCan("shipments.handover") }).data;
  return work ? { "/handover": handoverWaits(work) } : {};
}
