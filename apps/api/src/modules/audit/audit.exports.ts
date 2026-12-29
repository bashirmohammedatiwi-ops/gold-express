/** ملف سجل التغييرات */
import {
  AUDIT_ACTIONS,
  AUDIT_GROUP_LABELS,
  type AuditEntry,
  auditChanges,
  auditListQuery,
} from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { AuditService } from "./audit.service.ts";

const LIST: Column<AuditEntry>[] = [
  { label: "الوقت", kind: "moment", value: (e) => e.at },
  { label: "من", value: (e) => e.actorName ?? "النظام" },
  { label: "ما فعله", width: 26, value: (e) => AUDIT_ACTIONS[e.action] },
  { label: "على", value: (e) => (e.onSelf ? null : e.entityLabel) },
  { label: "الفرع", width: 14, value: (e) => e.branchName },
  { label: "بتغطية", value: (e) => e.coverRole },
  {
    label: "التفاصيل",
    width: 50,
    value: (e) =>
      auditChanges(e)
        .map(({ label, before, after }) =>
          before === null ? `${label}: ${after}` : `${label}: ${before} صار ${after}`,
        )
        .join("، "),
  },
  { label: "عنوان الجهاز", kind: "code", value: (e) => e.ip, excelOnly: true },
];

export function auditExports(app: App, exporter: Exporter, audit: AuditService): void {
  exporter.route(app, {
    name: "audit",
    permissions: ["audit.read"],
    query: auditListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["النوع", query.group && AUDIT_GROUP_LABELS[query.group]],
      ["الفرع", named("branch", query.branchId)],
      ["نشاط", named("user", query.userId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await audit.list(actor, query, maxRows);
      return {
        title: "سجل التغييرات",
        sheets: [sheet("السجل", LIST, items)],
        complete: nextCursor === null,
      };
    },
  });
}
