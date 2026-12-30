/** ملف التغطيات المؤقتة */
import { COVER_FILTERS, COVER_STATES, type Cover, coverListQuery } from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { CoversService } from "./covers.service.ts";

const LIST: Column<Cover>[] = [
  { label: "الموظف", width: 24, value: (c) => c.userName },
  { label: "عمله الأصلي", width: 24, value: (c) => `${c.homeRole}، ${c.homePlace}` },
  { label: "يغطي فرع", value: (c) => c.branchName },
  { label: "بدور", value: (c) => c.roleLabel },
  { label: "من يوم", width: 12, value: (c) => c.startsOn },
  { label: "آخر يوم", width: 12, value: (c) => c.endsOn },
  { label: "الحالة", width: 12, value: (c) => COVER_STATES[c.state] },
  { label: "السبب", width: 28, value: (c) => c.reason },
  { label: "أعطاها", value: (c) => c.givenByName },
  { label: "أُعطيت", kind: "moment", value: (c) => c.givenAt, excelOnly: true },
  { label: "أنهاها", value: (c) => c.endedByName, excelOnly: true },
  { label: "أُنهيت", kind: "moment", value: (c) => c.endedAt, excelOnly: true },
  { label: "سبب الإنهاء", width: 24, value: (c) => c.endReason, excelOnly: true },
];

export function coverExports(app: App, exporter: Exporter, covers: CoversService): void {
  exporter.route(app, {
    name: "covers",
    permissions: ["users.read"],
    query: coverListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["الموظف", named("user", query.userId)],
      ["الفرع", named("branch", query.branchId)],
      ["الحالة", query.state && COVER_FILTERS[query.state]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await covers.list(actor, query, maxRows);
      return {
        title: "التغطية المؤقتة",
        sheets: [sheet("التغطية المؤقتة", LIST, items)],
        complete: nextCursor === null,
      };
    },
  });
}
