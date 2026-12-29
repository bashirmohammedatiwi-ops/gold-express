/** ملفات الرحلات: القائمة، والمنفيست، والأكياس */
import {
  BAG_STATUS_LABELS,
  type Bag,
  bagListQuery,
  CARRIED_BY,
  formatDateTime,
  idParam,
  periodSaid,
  TRIP_COSTS,
  TRIP_STATUS_LABELS,
  type Trip,
  type TripShipment,
  type TripStatus,
  tripListQuery,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { seesTripCosts } from "../branch-routes/branch-routes.service.ts";
import type { BagsService } from "./bags.service.ts";
import type { TripsService } from "./trips.service.ts";

const TRIPS: Column<Trip>[] = [
  { label: "الرحلة", kind: "code", width: 9, value: (t) => String(t.id) },
  { label: "من", width: 14, value: (t) => t.fromBranchName },
  { label: "إلى", width: 14, value: (t) => t.toBranchName },
  { label: "السائق", value: (t) => t.driverName },
  { label: "من يحملها", value: (t) => carrierOf(t), excelOnly: true },
  { label: "المركبة", value: (t) => t.vehicle, excelOnly: true },
  { label: "الحالة", width: 17, value: (t) => TRIP_STATUS_LABELS[t.status] },
  { label: "حُمِّلت", kind: "number", value: (t) => t.loaded, total: true },
  { label: "وصلت", kind: "number", value: (t) => t.arrived, total: true },
  { label: "لم تصل", kind: "number", value: (t) => t.missing, total: true },
  { label: "انطلقت", kind: "moment", value: (t) => t.leftAt },
  { label: "المتوقع", kind: "moment", value: (t) => t.expectedAt, excelOnly: true },
  { label: "وصلت في", kind: "moment", value: (t) => t.arrivedAt, excelOnly: true },
];
/** لمن يرى كلفة الشركة. غيره لا يجد العمود */
const COSTS: Column<Trip>[] = [
  { label: "الكلفة (د.ع)", kind: "number", value: (t) => t.cost?.amount ?? null, total: true },
  {
    label: "سبب تغييرها",
    width: 22,
    excelOnly: true,
    value: (t) => t.cost?.note ?? null,
  },
];
const carrierOf = (trip: Trip) => trip.haulerName ?? CARRIED_BY[trip.carriedBy];

const MANIFEST: Column<TripShipment>[] = [
  { label: "رقم الشحنة", kind: "code", value: (s) => s.number },
  { label: "الكيس", kind: "code", value: (s) => s.bagCode },
  { label: "المنطقة", value: (s) => s.areaName ?? "بلا منطقة" },
  { label: "المبلغ (د.ع)", kind: "number", value: (s) => s.codAmount, total: true },
  { label: "وصلت", kind: "moment", value: (s) => s.arrivedAt },
  { label: "ملاحظة", width: 14, value: (s) => (s.isMissing ? "لم تصل" : null) },
];

const BAGS: Column<Bag>[] = [
  { label: "الكيس", kind: "code", value: (b) => b.code },
  { label: "من", value: (b) => b.fromBranchName },
  { label: "إلى", value: (b) => b.toBranchName },
  { label: "الحالة", value: (b) => BAG_STATUS_LABELS[b.status] },
  { label: "الشحنات فيه", kind: "number", value: (b) => b.count, total: true },
  { label: "الرحلة", kind: "code", value: (b) => b.tripId && String(b.tripId) },
  { label: "فُتح في", kind: "moment", value: (b) => b.createdAt },
];

const stampOf = (status: TripStatus) => {
  if (status === "cancelled") return "ملغى";
  return status === "loading" ? "مسودة" : null;
};

export function tripExports(
  app: App,
  exporter: Exporter,
  trips: TripsService,
  bags: BagsService,
): void {
  exporter.route(app, {
    name: "trips",
    permissions: ["shipments.read"],
    query: tripListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["الفرع", named("branch", query.branchId)],
      ["الاتجاه", query.heading && (query.heading === "in" ? "قادمة" : "خارجة")],
      ["الحالة", query.status && TRIP_STATUS_LABELS[query.status]],
      ["من", named("branch", query.fromBranchId)],
      ["إلى", named("branch", query.toBranchId)],
      [
        "انطلقت",
        query.leftFrom && query.leftTo ? periodSaid(query.leftFrom, query.leftTo) : undefined,
      ],
      ["الكلفة", query.cost && TRIP_COSTS[query.cost]],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await trips.list(actor, query, maxRows);
      return {
        title: "الرحلات",
        sheets: [sheet("الرحلات", seesTripCosts(actor) ? [...TRIPS, ...COSTS] : TRIPS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "trip",
    kind: "document",
    permissions: ["shipments.read"],
    query: idParam,
    read: async (actor, { id }) => {
      const trip = await trips.get(actor, id);
      return {
        title: `شحنات الرحلة ${id}`,
        stamp: stampOf(trip.status),
        sheets: [
          facts("الرحلة", [
            ["من", trip.fromBranchName],
            ["إلى", trip.toBranchName],
            ["السائق", trip.driverName],
            ["من يحملها", carrierOf(trip)],
            ["المركبة", trip.vehicle],
            ["الحالة", TRIP_STATUS_LABELS[trip.status]],
            ["الشحنات", trip.loaded],
            ["انطلقت", trip.leftAt && formatDateTime(trip.leftAt)],
            ["موعد الوصول", formatDateTime(trip.expectedAt)],
            ["وصلت", trip.arrivedAt && formatDateTime(trip.arrivedAt)],
            ["ملاحظة", trip.note],
          ]),
          sheet("الشحنات", MANIFEST, trip.shipments),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "bags",
    permissions: ["shipments.read"],
    query: bagListQuery,
    filters: (query) => [["الفرع", named("branch", query.branchId)]],
    read: async (actor, query) => ({
      title: "الأكياس",
      sheets: [sheet("الأكياس", BAGS, await bags.list(actor, query))],
    }),
  });
}
