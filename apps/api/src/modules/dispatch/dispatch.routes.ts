/** توزيع الشحنات على المندوبين */
import {
  assignBody,
  type DispatchArea,
  dispatchQuery,
  dispatchSchema,
  formatDate,
  pickBody,
  pickedSchema,
  suggestBody,
  suggestResultSchema,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow } from "../../http/guards.ts";
import type { Module } from "../../http/module.ts";
import { pick } from "./assign-picked.ts";
import { DispatchService } from "./dispatch.service.ts";

const AREAS: Column<DispatchArea>[] = [
  { label: "المنطقة", value: (a) => a.areaName },
  { label: "الشحنات", kind: "number", value: (a) => a.count, total: true },
  { label: "المبلغ (د.ع)", kind: "number", value: (a) => a.amount, total: true },
  { label: "بلا مندوب", kind: "number", value: (a) => a.unplanned, total: true },
  {
    label: "موزعة على",
    width: 40,
    value: (a) =>
      a.planned
        .map((p) => `${p.courierName} (${p.count})${p.overCash ? " فوق حد نقده" : ""}`)
        .join("، "),
  },
];

export const dispatchModule: Module = {
  name: "dispatch",
  register(app, { db, exporter }) {
    const dispatch = new DispatchService(db);
    const supervise = allow("couriers.supervise");

    exporter.route(app, {
      name: "dispatch",
      permissions: ["branches.read", "couriers.supervise"],
      query: dispatchQuery,
      filters: (query) => [
        ["الفرع", named("branch", query.branchId)],
        ["اليوم", formatDate(query.day)],
      ],
      read: async (actor, { branchId, day }) => ({
        title: "توزيع الشحنات على المندوبين",
        sheets: [sheet("المناطق", AREAS, (await dispatch.get(actor, branchId, day)).areas)],
      }),
    });

    app.get(
      "/api/dispatch",
      {
        onRequest: allow("branches.read", "couriers.supervise"),
        schema: { querystring: dispatchQuery, response: { 200: dispatchSchema } },
      },
      async (request) => dispatch.get(actorOf(request), request.query.branchId, request.query.day),
    );
    app.post(
      "/api/dispatch/suggest",
      {
        onRequest: supervise,
        schema: { body: suggestBody, response: { 200: suggestResultSchema } },
      },
      async (request) => dispatch.suggest(actorOf(request), request.body),
    );
    app.post(
      "/api/dispatch/assign",
      {
        onRequest: supervise,
        schema: {
          body: assignBody,
          response: { 200: z.object({ moved: z.number().int() }) },
        },
      },
      async (request) => dispatch.assign(actorOf(request), request.body),
    );
    app.post(
      "/api/dispatch/pick",
      { onRequest: supervise, schema: { body: pickBody, response: { 200: pickedSchema } } },
      async (request) => {
        const actor = actorOf(request);
        return db.asActor(actor, (tx) => pick(tx, actor, request.body));
      },
    );
  },
};
