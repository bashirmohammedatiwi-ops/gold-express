/** ملف الراجع: القائمة التي أمامه، ولمن يذهب ما فيها، وأعداد بقية القوائم */
import {
  FAILURE_REASONS,
  RETURN_LIST_LABELS,
  RETURN_LISTS,
  RETURN_SIZE_LABELS,
  type ReturnGroup,
  type ReturnRow,
  returnFiltersQuery,
  returnPlaceText,
  SCAN_KIND_LABELS,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { RETURN_READERS, type ReturnsService } from "./returns.service.ts";

const ROWS: Column<ReturnRow>[] = [
  { label: "رقم الشحنة", kind: "code", value: (r) => r.number },
  { label: "التاجر", value: (r) => r.merchantName },
  { label: "المتجر", value: (r) => r.storeName, excelOnly: true },
  { label: "فرع التاجر", width: 14, value: (r) => r.originBranchName },
  { label: "الزبون", value: (r) => r.recipientName, excelOnly: true },
  { label: "النوع", width: 8, value: (r) => RETURN_SIZE_LABELS[r.size] },
  { label: "السبب", width: 14, value: (r) => r.reason && FAILURE_REASONS[r.reason] },
  { label: "أين هي", width: 26, value: returnPlaceText },
  { label: "منذ", kind: "moment", value: (r) => r.since },
];
const GROUPS: Column<ReturnGroup>[] = [
  { label: "العمل", value: (g) => SCAN_KIND_LABELS[g.kind] },
  { label: "التاجر أو الفرع", width: 28, value: (g) => g.subject },
  { label: "كلها", kind: "number", value: (g) => g.count, total: true },
  { label: "تُمسح الآن", kind: "number", value: (g) => g.waiting, total: true },
];

export function returnExports(app: App, exporter: Exporter, returns: ReturnsService): void {
  exporter.route(app, {
    name: "returns",
    kind: "customers",
    permissions: [...RETURN_READERS],
    query: returnFiltersQuery,
    filters: (query) => [
      ["الفرع", named("branch", query.branchId)],
      ["القائمة", RETURN_LIST_LABELS[query.list]],
      ["النوع", query.size && RETURN_SIZE_LABELS[query.size]],
      ["التاجر", named("merchant", query.merchantId)],
      ["إلى فرع", named("branch", query.toBranchId)],
      ["الرحلة", query.tripId ? String(query.tripId) : undefined],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await returns.list(actor, query, maxRows);
      const counts = await returns.counts(actor, query.branchId);
      return {
        title: RETURN_LIST_LABELS[query.list],
        sheets: [
          sheet("الشحنات", ROWS, items),
          sheet("لمن تذهب", GROUPS, await returns.groups(actor, query)),
          facts(
            "كل القوائم",
            RETURN_LISTS.map((list) => [RETURN_LIST_LABELS[list], counts[list]] as const),
          ),
        ],
        complete: nextCursor === null,
      };
    },
  });
}
