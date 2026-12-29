import type { OwnHandoverWork, OwnPickupPlace } from "@dahab/shared";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { LIVE } from "@/lib/work-queries";
import { unreadQuery } from "../notices/queries";
import { useCan } from "../queries";

/** ما بين التاجر والمندوب الآن. يتجدد وحده، فالمندوب يعدّ وهو واقف */
export const handoverWorkQuery = queryOptions({
  queryKey: ["handover-work"],
  queryFn: () => api<OwnHandoverWork>("/merchant-app/handover-work"),
  ...LIVE,
});

/** المندوب عدّ من هذا المكان وينتظر كلمته. ما فيه ليس متروكاً، وبعدها يعرف ما بقي */
export const isCounting = (
  { confirms }: OwnHandoverWork,
  { storeName }: Pick<OwnPickupPlace, "storeName">,
): boolean => confirms.some((row) => row.kind === "pickup" && row.storeName === storeName);

/** أماكن فيها طلبات لم يُطلب لها مندوب بعد. من هنا كان يضيع: يضيف طلباً ويظن أنه أُرسل */
export const notSentIn = (work: OwnHandoverWork): OwnPickupPlace[] =>
  work.places.filter((place) => place.ready > 0 && !place.pickup && !isCounting(work, place));

/** العدد الذهبي بجانب كل قسم في القائمة: ما عليه هو، لا ما ينتظر المندوب */
export function useWaiting(): Partial<Record<string, number>> {
  const work = useQuery({ ...handoverWorkQuery, enabled: useCan("shipments.handover") }).data;
  const notices = { "/notices": useQuery(unreadQuery).data?.unread ?? 0 };
  if (!work) return notices;
  const pickups = work.confirms.filter(({ kind }) => kind === "pickup").length;
  const ready = notSentIn(work).reduce((sum, place) => sum + place.ready, 0);
  return {
    ...notices,
    "/handover": pickups + work.packing.length + ready,
    "/returns": work.confirms.length - pickups,
  };
}
