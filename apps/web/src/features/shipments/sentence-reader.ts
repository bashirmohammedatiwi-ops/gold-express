import { can, type FilterValues, type Me, readShipmentSentence } from "@dahab/shared";
import { type QueryClient, useQuery } from "@tanstack/react-query";
import { couriersQuery, RARELY } from "@/lib/queries";
import { branchNamesQuery } from "@/lib/work-queries";
import { useBranchCouriers } from "./list-filters";

/** يقرأ الجملة بأسماء فروع الشركة، وبمندوبي فرعه إذا كان في فرع */
export function useSentenceReader(enabled = true): (text: string) => FilterValues {
  const branches = useQuery({ ...branchNamesQuery, enabled }).data ?? [];
  const couriers = useBranchCouriers(enabled);
  const named = couriers?.map(({ id, fullName }) => ({ id, name: fullName })) ?? [];
  return (text) => readShipmentSentence(text, { branches, couriers: named });
}

/** لا نحمّل دليل الفروع والمندوبين لمجرد فتح شاشة الموظف أو البحث برقم. */
export async function resolveSentence(
  client: QueryClient,
  me: Me["user"],
  text: string,
): Promise<FilterValues> {
  if (/^[\d٠-٩۰-۹\s+-]+$/.test(text)) return { q: text };
  const [branches, people] = await Promise.all([
    client.fetchQuery({ ...branchNamesQuery, retry: false }).catch(() => []),
    me.branchId !== null && can(me, "branches.read")
      ? client
          .fetchQuery({ ...couriersQuery(me.branchId), staleTime: RARELY, retry: false })
          .catch(() => [])
      : [],
  ]);
  return readShipmentSentence(text, {
    branches,
    couriers: people.map(({ id, fullName }) => ({ id, name: fullName })),
  });
}
