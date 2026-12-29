import { type FilterValues, readShipmentSentence } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { branchNamesQuery } from "@/lib/work-queries";
import { useBranchCouriers } from "./list-filters";

/** يقرأ الجملة بأسماء فروع الشركة، وبمندوبي فرعه إذا كان في فرع */
export function useSentenceReader(): (text: string) => FilterValues {
  const branches = useQuery(branchNamesQuery).data ?? [];
  const couriers = useBranchCouriers();
  const named = couriers?.map(({ id, fullName }) => ({ id, name: fullName })) ?? [];
  return (text) => readShipmentSentence(text, { branches, couriers: named });
}
