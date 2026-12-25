/** ما يحتاج انتباه الفرع الآن */
import {
  BRANCH_ALERTS,
  type BranchAlert,
  branchAlertSchema,
  branchAlertsQuery,
  type Permission,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { BranchAlertsService } from "./branch-alerts.service.ts";

/** من يعمل في الفرع، ومن يشرف عليه من الإقليم والإدارة العامة */
const READERS: [Permission, ...Permission[]] = [
  "branches.read",
  "shipments.store",
  "couriers.witness",
  "couriers.supervise",
];

const ALERTS: Column<BranchAlert>[] = [
  { label: "التنبيه", width: 34, value: (a) => BRANCH_ALERTS[a.kind] },
  { label: "العدد", kind: "number", value: (a) => a.count },
  { label: "أقدمها", width: 50, value: (a) => a.first.map(({ label }) => label).join("، ") },
];

export const branchAlertsModule: Module = {
  name: "branch-alerts",
  register(app, { db, exporter }) {
    const alerts = new BranchAlertsService(db);

    exporter.route(app, {
      name: "branch-alerts",
      permissions: [...READERS],
      query: branchAlertsQuery,
      filters: (query) => [["الفرع", named("branch", query.branchId)]],
      read: async (actor, { branchId }) => ({
        title: "تنبيهات الفرع",
        sheets: [sheet("التنبيهات", ALERTS, await alerts.list(actor, branchId))],
      }),
    });
    app.get(
      "/api/branch-alerts",
      {
        onRequest: allow(...READERS),
        schema: {
          querystring: branchAlertsQuery,
          response: { 200: z.array(branchAlertSchema) },
        },
      },
      async (request) => alerts.list(actorOf(request), request.query.branchId),
    );
  },
};
