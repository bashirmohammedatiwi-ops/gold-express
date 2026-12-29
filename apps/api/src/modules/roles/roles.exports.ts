/** ملف الأدوار وصلاحياتها */
import { PERMISSION_LABELS, type Role, SCOPE_LABELS } from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import type { RolesService } from "./roles.service.ts";

const LIST: Column<Role>[] = [
  { label: "الدور", value: (r) => r.label },
  { label: "وصفه", width: 28, value: (r) => r.hint },
  { label: "النطاق", value: (r) => r.scopes.map((scope) => SCOPE_LABELS[scope]).join("، ") },
  {
    label: "الصلاحيات",
    width: 60,
    value: (r) => r.permissions.map((permission) => PERMISSION_LABELS[permission]).join("، "),
  },
  {
    label: "التحقق بخطوتين",
    width: 14,
    value: (r) => (r.requiresMfa ? "إلزامي" : "اختياري"),
  },
  { label: "عدد من يحمله", kind: "number", width: 14, value: (r) => r.holders },
];

export function roleExports(app: App, exporter: Exporter, roles: RolesService): void {
  exporter.route(app, {
    name: "roles",
    permissions: ["dashboard.use"],
    query: z.object({}),
    read: async (actor) => ({
      title: "الأدوار والصلاحيات",
      sheets: [sheet("الأدوار", LIST, await roles.list(actor))],
    }),
  });
}
