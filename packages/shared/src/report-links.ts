/**
 * الشحنات التي يعدّها كل رقم في التقارير، بشروط قائمة الشحنات نفسها. الشاشة تفتح بها القائمة،
 * والاختبار يقارن بها كل رقم بعدد قائمته.
 */
import {
  type CouriersBy,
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
import type { WorkStage } from "./work-stages.ts";

interface Days {
  from: string;
  to: string;
}
const daysOn = (
  basis: DateBasis | "delivered" | "failed" | "called",
  { from, to }: Days,
): FilterValues => ({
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

/** مرحلة، أو كل ما لم ينته، حيث هي الآن */
export const mapList = (
  { regionId, branchId }: PlaceText,
  { stage, isLate }: { stage?: WorkStage; isLate?: boolean },
): FilterValues => ({
  ...written({ regionId: branchId ? "" : regionId, atBranchId: branchId, stage }),
  ...(isLate ? { late: "true" } : !stage && { open: "true" }),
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

/** المندوب، أو أيامه، أو يوم في المكان كله. من فشل مرتين زيارتان عنده وشحنة واحدة في القائمة */
export const courierList = (
  query: Days & PlaceText & { by: CouriersBy; courierId?: string | undefined },
  { key, result }: { key?: string; result: "delivered" | "failed" },
): FilterValues => {
  const days = query.by === "day" && key ? { from: key, to: key } : query;
  const courierId = query.by === "courier" && key ? key : query.courierId;
  const where = written({ regionId: query.regionId, atBranchId: query.branchId });
  return result === "delivered"
    ? {
        ...where,
        ...written({ lastCourierId: courierId }),
        ...daysOn("delivered", days),
      }
    : { ...touching(query), ...written({ failedBy: courierId }), ...daysOn("failed", days) };
};

/** ما اتصل بشأنه الموظف، أو ما اتُصل بشأنه في هذه الأيام */
export const calledList = (
  query: Days & PlaceText,
  { day, who }: { day?: string | undefined; who?: string | undefined },
): FilterValues => ({
  ...touching(query),
  ...written({ calledBy: who }),
  ...daysOn("called", day ? { from: day, to: day } : query),
});

/** إقفالات نقده التي بقي فيها فرق، لقائمة استلام النقد لا الشحنات */
export const differencesList = ({ from, to, branchId }: Days & PlaceText, courierId: string) => ({
  ...written({ branchId, courierId }),
  ...{ differs: "true", closedFrom: from, closedTo: to },
});

export const repeatedList = (query: Days & PlaceText, number: string): FilterValues => ({
  ...daysOn("created", query),
  ...touching(query),
  sameAs: number,
});
