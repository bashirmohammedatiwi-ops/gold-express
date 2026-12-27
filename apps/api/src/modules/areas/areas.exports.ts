/** ملف المناطق */
import { AREA_STATES, type Area, GOVERNORATE_CODES, GOVERNORATES } from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import { type AreasService, zoneName } from "./areas.service.ts";

const LIST: Column<Area>[] = [
  { label: "المحافظة", value: (a) => GOVERNORATES[a.governorate] },
  { label: "المنطقة", width: 30, value: (a) => a.name },
  { label: "الموقع", value: (a) => zoneName(a.isCenter) },
  { label: "يوصل لها فرع", value: (a) => a.branchName },
  {
    label: "الحالة",
    width: 12,
    value: (a) => (a.isActive ? AREA_STATES.active : AREA_STATES.stopped),
  },
];

const query = z.object({ governorate: z.enum(GOVERNORATE_CODES).optional() });

export function areaExports(app: App, exporter: Exporter, areas: AreasService): void {
  exporter.route(app, {
    name: "areas",
    permissions: ["branches.read"],
    query,
    filters: ({ governorate }) => [["المحافظة", governorate && GOVERNORATES[governorate]]],
    read: async (actor, { governorate }) => {
      const all = await areas.list(actor);
      const shown = governorate ? all.filter((area) => area.governorate === governorate) : all;
      return { title: "المناطق", sheets: [sheet("المناطق", LIST, shown)] };
    },
  });
}
