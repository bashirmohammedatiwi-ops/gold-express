/** توزيع الشحنات على المندوبين */
import {
  AREA_GAPS,
  type AreaCouriers,
  areaCouriersBody,
  areaCouriersListSchema,
  areaCouriersQuery,
  assignBody,
  type DispatchArea,
  dispatchQuery,
  dispatchSchema,
  formatDate,
  idParam,
  pickBody,
  pickedSchema,
  suggestBody,
  suggestResultSchema,
  ZONE_NAMES,
  zoneOf,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import { named } from "../../exports/filters.ts";
import { actorOf, allow, metaOf } from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { notFound } from "../../lib/errors.ts";
import { CouriersService } from "../courier-days/couriers.service.ts";
import { areaCouriers, setAreaCouriers } from "./area-couriers.ts";
import { pick } from "./assign-picked.ts";
import { DispatchService } from "./dispatch.service.ts";
import { pickStatus, pickStatusBody } from "./pick-status.ts";
import { assertNotPast, isWorking, loadOf } from "./plan-rules.ts";
import { selectionOwner, verifySelectionOwner } from "./selection-owner.ts";

const AREAS: Column<DispatchArea>[] = [
  { label: "المنطقة", value: (a) => a.areaName },
  { label: "الموقع", value: (a) => ZONE_NAMES[zoneOf(a.isCenter)] },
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

const AREA_COURIERS: Column<AreaCouriers>[] = [
  { label: "المنطقة", value: (a) => a.areaName },
  { label: "الموقع", value: (a) => ZONE_NAMES[zoneOf(a.isCenter)] },
  { label: "في المخزن", kind: "number", value: (a) => a.waiting, total: true },
  { label: "بترتيب الأولوية", width: 40, value: (a) => namesOf(a, true) },
  { label: "يعرفونها بلا ترتيب", width: 40, value: (a) => namesOf(a, false) },
];
const namesOf = ({ couriers }: AreaCouriers, isRanked: boolean) =>
  couriers
    .filter(({ priority }) => (priority !== null) === isRanked)
    .map(({ courierName }) => courierName)
    .join("، ");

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
    exporter.route(app, {
      name: "area-couriers",
      permissions: ["branches.read", "couriers.supervise"],
      query: areaCouriersQuery,
      filters: ({ branchId, gap, zone }) => [
        ["الفرع", named("branch", branchId)],
        ["المناطق", gap && AREA_GAPS[gap]],
        ["الموقع", zone && ZONE_NAMES[zone]],
      ],
      read: async (actor, query) => ({
        title: "من يأخذ كل منطقة",
        sheets: [sheet("المناطق", AREA_COURIERS, (await areaCouriers(db, actor, query)).items)],
      }),
    });
    app.get(
      "/api/dispatch/areas",
      {
        onRequest: allow("branches.read", "couriers.supervise"),
        schema: { querystring: areaCouriersQuery, response: { 200: areaCouriersListSchema } },
      },
      async (request) => areaCouriers(db, actorOf(request), request.query),
    );
    app.put(
      "/api/dispatch/areas/:id",
      {
        onRequest: supervise,
        schema: { params: idParam, body: areaCouriersBody, response: { 200: ok } },
      },
      async (request) => {
        const { params, body } = request;
        await setAreaCouriers(db, actorOf(request), params.id, body, metaOf(request));
        return done;
      },
    );
    // أهلية يوم التوزيع لا يوم الإقفال، ودون إرسال تفاصيل عهدة المندوب للماسح.
    const couriers = new CouriersService(db);
    app.get(
      "/api/dispatch/available",
      {
        onRequest: supervise,
        schema: {
          querystring: dispatchQuery,
          response: {
            200: z.array(
              z.object({
                courierId: z.uuid(),
                courierName: z.string(),
                assigned: z.number().int(),
                load: z.number().int(),
              }),
            ),
          },
        },
      },
      async (request) => {
        const actor = actorOf(request);
        const { branchId, day } = request.query;
        if (actor.scope !== "branch" || actor.branchId !== branchId) throw notFound("الفرع");
        assertNotPast(day);
        return (await couriers.list(actor, branchId, day)).filter(isWorking).map((row) => ({
          courierId: row.courierId,
          courierName: row.courierName,
          assigned: loadOf(row),
          load: row.load,
        }));
      },
    );

    app.post(
      "/api/dispatch/pick-status",
      {
        onRequest: supervise,
        schema: {
          body: pickStatusBody,
          response: { 200: z.object({ confirmed: z.array(z.string()) }) },
        },
      },
      async (request) => {
        const actor = actorOf(request);
        return db.asActor(actor, (tx) => pickStatus(tx, actor, request.body));
      },
    );

    app.post(
      "/api/dispatch/pick",
      {
        onRequest: supervise,
        schema: { body: pickBody.extend(selectionOwner), response: { 200: pickedSchema } },
      },
      async (request) => {
        const actor = actorOf(request);
        verifySelectionOwner(actor.id, request.body.expectedUserId);
        return db.asActor(actor, (tx) => pick(tx, actor, request.body));
      },
    );
  },
};
