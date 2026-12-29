import {
  type BranchCourier,
  can,
  type FilterValues,
  type NamedThing,
  NO_ONE,
  SHIPMENT_COLUMN_CODES,
  SHIPMENT_CONDITIONS,
  SHIPMENT_FILTER_KEYS,
  type ShipmentColumn,
  type ShipmentFilter,
  type ShipmentSummary,
} from "@dahab/shared";
import { useQueries, useQuery } from "@tanstack/react-query";
import { queryString } from "@/lib/api";
import { useFilters } from "@/lib/filters";
import {
  couriersQuery,
  RARELY,
  reasonsQuery,
  regionsQuery,
  staffNameQuery,
  stationsQuery,
  useMe,
} from "@/lib/queries";
import { branchNamesQuery } from "@/lib/work-queries";
import { reasonChoices } from "../reasons/reason-text";

const KEYS = [...SHIPMENT_FILTER_KEYS, "columns"] as const;
const NOTHING = Object.fromEntries(SHIPMENT_FILTER_KEYS.map((key) => [key, ""])) as Record<
  ShipmentFilter,
  string
>;

/** فلاتر القائمة وأعمدتها، كلها في الرابط */
export function useShipmentFilters() {
  const [{ columns, ...filters }, set] = useFilters(...KEYS);
  const chosen = columns
    .split(",")
    .filter((code): code is ShipmentColumn => SHIPMENT_COLUMN_CODES.includes(code as never));
  return {
    filters,
    columns: chosen,
    change: (values: FilterValues) => set(values),
    /** بحث آخر كامل: ما لم يُذكر فيه يُلغى */
    replace: ({ columns: saved, ...values }: FilterValues & { columns?: string | undefined }) =>
      set({ ...NOTHING, ...values, ...(saved !== undefined && { columns: saved }) }),
    setColumns: (codes: readonly ShipmentColumn[]) => set({ columns: codes.join(",") }),
  };
}

export const listHref = (values: FilterValues): string => `/shipments${queryString(values)}`;

const written = (values: Partial<Record<string, string>>): string =>
  JSON.stringify(
    Object.entries(values)
      .filter(([, value]) => value)
      .sort(),
  );
export const isSameSearch = (one: FilterValues, other: FilterValues): boolean =>
  written(one) === written(other);

/** مندوبو فرع من ينظر. من يرى أكثر من فرع لا قائمة واحدة لهم عنده */
export function useBranchCouriers(enabled = true): BranchCourier[] | undefined {
  const me = useMe();
  const { branchId } = me;
  return useQuery({
    ...couriersQuery(branchId ?? 0),
    enabled: enabled && branchId !== null && can(me, "branches.read"),
    refetchInterval: false,
    staleTime: RARELY,
  }).data;
}

/** اسم ما في الرابط رقمه. التاجر والمندوب من أول شحنة لهما في القائمة، فلا نطلب ملفيهما */
export function useNameOf(filters: FilterValues, first?: ShipmentSummary) {
  const me = useMe();
  const canReadBranches = can(me, "branches.read");
  const needed = new Set<NamedThing>();
  const staffIds = new Set<string>();
  for (const key of SHIPMENT_FILTER_KEYS) {
    const id = filters[key];
    const kind = SHIPMENT_CONDITIONS[key].names;
    if (!kind || !id || id === NO_ONE) continue;
    needed.add(kind);
    if (kind === "staff") staffIds.add(id);
  }
  const branches = useQuery({ ...branchNamesQuery, enabled: needed.has("branch") }).data;
  const stations = useQuery({
    ...stationsQuery,
    staleTime: RARELY,
    enabled: canReadBranches && needed.has("station"),
  }).data;
  const regions = useQuery({
    ...regionsQuery,
    enabled: canReadBranches && needed.has("region"),
  }).data;
  const couriers = useBranchCouriers(needed.has("courier"));
  const reasons = reasonChoices(
    useQuery({ ...reasonsQuery, enabled: needed.has("reason") }).data ?? [],
  );
  // من أدخلها أو لم يقدر على تسليمها ليس مكتوباً في الشحنة، فيُسأل عن اسمه
  const ids = can(me, "users.read") ? [...staffIds] : [];
  const staff = useQueries({ queries: ids.map((id) => staffNameQuery(id)) });
  return (thing: NamedThing, id: string): string | undefined => {
    if (thing === "merchant") return first?.merchantName;
    if (thing === "store") return first?.storeName ?? undefined;
    if (thing === "lastCourier") return first?.courierName ?? undefined;
    if (thing === "staff") return staff[ids.indexOf(id)]?.data ?? undefined;
    if (thing === "courier") {
      return couriers?.find((one) => one.id === id)?.fullName ?? first?.holderName ?? undefined;
    }
    if (thing === "reason") return reasons.find((one) => String(one.id) === id)?.name;
    if (thing !== "branch" && !canReadBranches) return undefined;
    const named = { branch: branches, station: stations, region: regions }[thing];
    return named?.find((one) => String(one.id) === id)?.name;
  };
}
