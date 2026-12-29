/** المطابقة من جهة من يقرؤها: موظفنا، أو الشركة من بوابتها. الشاشة واحدة، ويختلف الكلام والمسار */
import type {
  ReconcileReason,
  ReconcileRow,
  ReconcileWords,
  Reconciliation,
  ReconciliationFile,
} from "@dahab/shared";
import { queryOptions } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { type Filters, listQuery } from "@/lib/work-queries";

export interface ReconcileSide {
  words: ReconcileWords;
  /** مسار الشاشات */
  screens: string;
  /** أين تُقرأ في السيرفر وإلى أين يُرفع الكشف، بعد ‎/api/‎ */
  list: string;
  one: (id: number) => string;
  /** ما يُفعل بعد هذا السبب، لمن يتابع */
  advice?: (reason: ReconcileReason) => string;
}

export const reconciliationsOf = (side: ReconcileSide) => listQuery<Reconciliation>(side.list, {});
export const reconciliationOf = (side: ReconcileSide, id: number) =>
  queryOptions({
    queryKey: [side.one(id)],
    queryFn: () => api<ReconciliationFile>(`/${side.one(id)}`),
  });
export const rowsOf = (side: ReconcileSide, id: number, filters: Filters) =>
  listQuery<ReconcileRow>(`${side.one(id)}/rows`, filters);
