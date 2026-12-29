import { FIRST_PERIOD, periodSaid } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { useFilters } from "@/lib/filters";
import { branchesQuery, regionsQuery, useMe } from "@/lib/queries";

/** ما يُختار في أعلى كل تقرير: أيامه ومكانه، ثم ما يخصه وحده. كله في الرابط */
export function useReport<Own extends string = never>(...own: Own[]) {
  const keys: ReportKey[] = ["from", "to", "regionId", "branchId"];
  const [chosen, set] = useFilters<ReportKey | Own>(...keys, ...own);
  const [from, to] = [chosen.from || FIRST_PERIOD.from, chosen.to || FIRST_PERIOD.to];
  const filters: Record<ReportKey | Own, string> = { ...chosen, from, to };
  return {
    filters,
    set,
    /** «من 1 كانون الثاني 2026 إلى 7 كانون الثاني 2026» */
    period: periodSaid(from, to),
  };
}
type ReportKey = "from" | "to" | "regionId" | "branchId";
export type Placed = { regionId: string; branchId: string };

/** أسماء بعض الأقاليم تبدأ بالكلمة نفسها */
export const regionNamed = (name = "") => (name.startsWith("إقليم") ? name : `إقليم ${name}`);

/** اسم المكان الذي تعدّه الشاشة الآن */
export function usePlaceName({ regionId, branchId }: Placed): string {
  const me = useMe();
  const branches = useQuery(branchesQuery).data ?? [];
  const regions = useQuery(regionsQuery).data ?? [];
  const named = (list: { id: number; name: string }[], id: string) =>
    list.find((one) => String(one.id) === id)?.name;
  if (me.branchName) return me.branchName;
  if (branchId) return named(branches, branchId) ?? "";
  if (regionId) return regionNamed(named(regions, regionId));
  return me.regionName ? regionNamed(me.regionName) : "كل الفروع";
}
