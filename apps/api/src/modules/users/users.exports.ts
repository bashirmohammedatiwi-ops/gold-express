/** ملف الفريق */
import { SCOPE_LABELS, type User, userListQuery } from "@dahab/shared";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named, searched } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { UsersService } from "./users.service.ts";

const stateOf = ({ isActive }: { isActive: boolean }) => (isActive ? "فعال" : "متوقف");
const PENDING = { mfa: "بلا تحقق بخطوتين", first_login: "لم يدخل بعد" };

const LIST: Column<User>[] = [
  { label: "الاسم", width: 26, value: (u) => u.fullName },
  { label: "الموبايل", kind: "code", value: (u) => u.phone },
  { label: "الدور", value: (u) => u.roleLabel },
  { label: "النطاق", value: (u) => u.branchName ?? u.regionName ?? SCOPE_LABELS[u.scope] },
  { label: "المحطة", value: (u) => u.stationName, excelOnly: true },
  { label: "التحقق بخطوتين", width: 14, value: (u) => (u.mfaEnabled ? "مفعّل" : "غير مفعّل") },
  { label: "آخر دخول", kind: "moment", value: (u) => u.lastLoginAt },
  { label: "أُضيف", kind: "moment", value: (u) => u.createdAt, excelOnly: true },
  { label: "الحالة", width: 10, value: stateOf },
];

export function userExports(app: App, exporter: Exporter, users: UsersService): void {
  exporter.route(app, {
    name: "users",
    permissions: ["users.read"],
    query: userListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["بحث", searched(query.q)],
      ["الدور", named("role", query.role)],
      ["الفرع", named("branch", query.branchId)],
      ["الحالة", query.status && stateOf({ isActive: query.status === "active" })],
      ["مرشحو التغطية", query.coverEligible ? "فقط" : undefined],
      ["ينتظر", query.pending && PENDING[query.pending]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await users.list(actor, query, maxRows);
      return {
        title: "الموظفون",
        sheets: [sheet("الموظفون", LIST, items)],
        complete: nextCursor === null,
      };
    },
  });
}
