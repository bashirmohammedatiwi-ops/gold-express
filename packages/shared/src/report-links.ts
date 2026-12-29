/**
 * الشحنات التي يعدّها كل رقم في التقارير، بشروط قائمة الشحنات نفسها. الشاشة تفتح بها القائمة،
 * والاختبار يقارن بها كل رقم بعدد قائمته.
 */
import type { OutcomesBy } from "./contracts/reports.ts";
import { NO_ONE } from "./contracts/shipments.ts";
import type { DateBasis } from "./reports.ts";
import type { FilterValues } from "./shipment-conditions.ts";
import type { Outcome } from "./shipment-outcomes.ts";

interface Days {
  from: string;
  to: string;
}
const daysOn = (basis: DateBasis, { from, to }: Days): FilterValues => ({
  [`${basis}From`]: from,
  [`${basis}To`]: to,
});
/** المكان كما في الرابط نصاً، أو كما قُرئ منه رقماً */
export interface PlaceText {
  regionId?: number | string | undefined;
  branchId?: number | string | undefined;
}
const written = (values: Record<string, number | string | undefined>): FilterValues =>
  Object.fromEntries(
    Object.entries(values).flatMap(([key, value]) => (value ? [[key, String(value)]] : [])),
  );

/** خرجت من المكان أو تصل إليه */
const touching = ({ regionId, branchId }: PlaceText) =>
  written({ touchesRegionId: regionId, branchId });

const KEY_FILTERS: Record<OutcomesBy, (key: string | null) => FilterValues> = {
  governorate: (key) => ({ governorate: key ?? "" }),
  merchant: (key) => ({ merchantId: key ?? "" }),
  store: (key) => ({ storeId: key ?? NO_ONE }),
  courier: (key) => ({ lastCourierId: key ?? NO_ONE }),
  toBranch: (key) => (key === null ? { needsArea: "true" } : { toBranchId: key }),
  fromBranch: (key) => ({ fromBranchId: key ?? "" }),
};
/** key غير موجود: كل صفوف التقرير. outcome غير موجود: كل ما في الصف */
export const outcomesList = (
  query: Days & PlaceText & { basis: DateBasis; by: OutcomesBy },
  { key, outcome }: { key?: string | null; outcome?: Outcome },
): FilterValues => ({
  ...daysOn(query.basis, query),
  ...touching(query),
  ...(key !== undefined && KEY_FILTERS[query.by](key)),
  ...(outcome && { outcome }),
});
