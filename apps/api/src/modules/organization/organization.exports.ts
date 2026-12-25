/** ملفات الأقاليم والمحطات. ملف الفروع مع أرقامها في قسم اللوحة */
import { idText, type Region, STATION_KIND_LABELS, type Station } from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { RegionsService } from "./regions.service.ts";
import type { StationsService } from "./stations.service.ts";

const REGIONS: Column<Region>[] = [
  { label: "الإقليم", value: (r) => r.name },
  { label: "عدد الفروع", kind: "number", value: (r) => r.branchCount },
  { label: "الحالة", width: 12, value: (r) => (r.isActive ? "فعال" : "متوقف") },
];

const STATIONS: Column<Station>[] = [
  { label: "المحطة", value: (s) => s.name },
  { label: "الفرع", value: (s) => s.branchName },
  { label: "النوع", value: (s) => STATION_KIND_LABELS[s.kind] },
  { label: "العنوان", width: 28, value: (s) => s.address },
  { label: "الموظفون", kind: "number", value: (s) => s.staffCount },
  { label: "الشحنات فيها الآن", kind: "number", width: 15, value: (s) => s.shipmentCount },
  { label: "الحالة", width: 12, value: (s) => (s.isActive ? "تعمل" : "متوقفة") },
];

export function organizationExports(
  app: App,
  exporter: Exporter,
  regions: RegionsService,
  stations: StationsService,
): void {
  exporter.route(app, {
    name: "regions",
    permissions: ["branches.read"],
    query: z.object({}),
    read: async (actor) => ({
      title: "الأقاليم",
      sheets: [sheet("الأقاليم", REGIONS, await regions.list(actor))],
    }),
  });
  exporter.route(app, {
    name: "stations",
    permissions: ["branches.read"],
    query: z.object({ branchId: idText.optional() }),
    filters: ({ branchId }) => [["الفرع", named("branch", branchId)]],
    read: async (actor, { branchId }) => {
      const all = await stations.list(actor);
      const shown = branchId ? all.filter((station) => station.branchId === branchId) : all;
      return { title: "المحطات", sheets: [sheet("المحطات", STATIONS, shown)] };
    },
  });
}
