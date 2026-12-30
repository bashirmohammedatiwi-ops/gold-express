import type { ScanRow } from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api, queryString } from "./api";

const EVERY = 2_000;
const KEPT = 60;
const MAX_PAGES = 4;
/** مسحتان معاً: قد تُحفظ صاحبة الرقم الأصغر بعد الأكبر، فتُطلب آخر الثواني مرة ثانية */
const OVERLAP = 10_000;

interface Listed {
  items: ScanRow[];
  nextCursor: number | null;
}

/** آخر مسحة لا يأتي قبلها جديد. الوقت من السيرفر وحده، فساعة الجهاز قد تخطئ */
export function settledId(known: readonly ScanRow[]): number | undefined {
  const newest = Math.max(...known.map(({ at }) => Date.parse(at)));
  return known.find(({ at }) => Date.parse(at) <= newest - OVERLAP)?.id;
}

/** الجديد فوق المعروف، الأحدث أولاً وبلا تكرار */
export const mergeScans = (known: readonly ScanRow[], fresh: readonly ScanRow[]): ScanRow[] =>
  [...new Map([...known, ...fresh].map((scan) => [scan.id, scan])).values()]
    .sort((a, b) => b.id - a.id)
    .slice(0, KEPT);

/** كل مسحات الفرع لحظة بلحظة. لا يُطلب إلا ما جاء بعد المعروف */
export const liveScansQuery = (branchId: number, scope: string, day: string) =>
  queryOptions({
    queryKey: ["scans", "live", branchId, scope, day],
    queryFn: async ({ client, queryKey, signal }): Promise<ScanRow[]> => {
      const known = client.getQueryData<ScanRow[]>(queryKey) ?? [];
      const after = settledId(known);
      const filters = { branchId, from: day, to: day, after };
      const fresh: ScanRow[] = [];
      let cursor: number | null = null;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const listed: Listed = await api(`/scans${queryString({ ...filters, cursor })}`, {
          signal,
        });
        fresh.push(...listed.items);
        cursor = listed.nextCursor;
        // أول قراءة تكفيها صفحة. بعدها لا تفوت مسحة ولو كثرت
        if (cursor === null || after === undefined) break;
      }
      return mergeScans(known, fresh);
    },
    refetchInterval: EVERY,
    // شاشة معلقة لا يلمسها أحد
    refetchIntervalInBackground: true,
    staleTime: 0,
    retry: false,
  });
