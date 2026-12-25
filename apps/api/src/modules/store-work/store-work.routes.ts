/** عمل المخزن الآن */
import {
  formatDateTime,
  type Permission,
  SCAN_KIND_LABELS,
  type StoreWorkItem,
  storeWorkItemSchema,
  storeWorkQuery,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { StoreWorkService } from "./store-work.service.ts";

const READERS: [Permission, ...Permission[]] = ["branches.read", "shipments.store"];

const WORK: Column<StoreWorkItem>[] = [
  { label: "العمل", value: (w) => SCAN_KIND_LABELS[w.kind] },
  { label: "مع من أو إلى أين", width: 28, value: (w) => w.subject },
  { label: "بقي", kind: "number", value: (w) => w.waiting },
  { label: "أُنجز", kind: "number", value: (w) => w.done },
  { label: "الموعد", value: (w) => w.at && formatDateTime(w.at) },
];

export const storeWorkModule: Module = {
  name: "store-work",
  register(app, { db, exporter }) {
    const work = new StoreWorkService(db);
    exporter.route(app, {
      name: "store-work",
      permissions: [...READERS],
      query: storeWorkQuery,
      filters: (query) => [["الفرع", named("branch", query.branchId)]],
      read: async (actor, { branchId }) => ({
        title: "عمل المخزن",
        sheets: [sheet("العمل", WORK, await work.list(actor, branchId))],
      }),
    });
    app.get(
      "/api/store-work",
      {
        onRequest: allow(...READERS),
        schema: { querystring: storeWorkQuery, response: { 200: z.array(storeWorkItemSchema) } },
      },
      async (request) => work.list(actorOf(request), request.query.branchId),
    );
  },
};
