/**
 * الشحنات التي يعدّها كل رقم في التقارير، بشروط قائمة الشحنات نفسها. الشاشة تفتح بها القائمة،
 * والاختبار يقارن بها كل رقم بعدد قائمته.
 */
import {
  type EnteredBy,
  type MerchantsRow,
  type OutcomesBy,
  SILENT_DAYS,
  type StuckBy,
  type StuckCounts,
} from "./contracts/reports.ts";
import { NO_ONE } from "./contracts/shipments.ts";

import type { DateBasis } from "./reports.ts";
import type { EntrySource } from "./shipment.ts";
import type { FilterValues } from "./shipment-conditions.ts";
import type { Outcome } from "./shipment-outcomes.ts";
import { addDays } from "./work-days.ts";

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

/** ما خرج من فروع المكان: من أدخلها يعمل فيها أو أحد تجارها */
export const enteredList = (
  query: Days &
    PlaceText & {
      by: EnteredBy;
      merchantId?: number | string | undefined;
      enteredBy?: string | undefined;
    },
  { key, source, notStored }: { key?: string | null; source?: EntrySource; notStored?: boolean },
): FilterValues => ({
  ...(query.by === "day" && key ? { createdFrom: key, createdTo: key } : daysOn("created", query)),
  ...written({
    fromRegionId: query.regionId,
    fromBranchId: query.branchId,
    merchantId: query.merchantId,
    enteredBy: query.enteredBy,
    source,
    notStored: notStored ? "true" : undefined,
  }),
  ...(key !== undefined && query.by === "who" && { enteredBy: key ?? NO_ONE }),
  ...(key && query.by === "merchant" && { merchantId: key }),
  ...(key && query.by === "branch" && { fromBranchId: key }),
});

const STUCK_FILTERS: Record<keyof StuckCounts, FilterValues> = {
  open: { open: "true" },
  late: { late: "true" },
  days3: { idleDays: "3" },
  days7: { idleDays: "7" },
  days14: { idleDays: "14" },
  postponed: { postponed: "past" },
};
/** المفتوحة وحدها، حيث هي الآن */
export const stuckList = (
  { regionId, branchId, by }: PlaceText & { by: StuckBy },
  { key, count }: { key?: string | null; count: keyof StuckCounts },
): FilterValues => ({
  ...written({ regionId, atBranchId: branchId }),
  ...STUCK_FILTERS[count],
  ...(key && by === "branch" && { atBranchId: key }),
  ...(key && by === "stage" && { status: key }),
  ...(key && by === "merchant" && { merchantId: key }),
  ...(key !== undefined && by === "courier" && { courierId: key ?? NO_ONE }),
});

/** ما أرسله التاجر في آخر شهر قبل أن يتوقف */
export const beforeSilenceList = ({ id, lastDay }: MerchantsRow): FilterValues =>
  lastDay === null
    ? {}
    : {
        merchantId: String(id),
        createdFrom: addDays(lastDay, 1 - SILENT_DAYS.month),
        createdTo: lastDay,
      };

export const repeatedList = (query: Days & PlaceText, number: string): FilterValues => ({
  ...daysOn("created", query),
  ...touching(query),
  sameAs: number,
});
