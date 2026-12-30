/** ملف المناطق */
import {
  AREA_STATES,
  type Area,
  GOVERNORATE_CODES,
  GOVERNORATES,
  ZONE_CODES,
  ZONE_NAMES,
  zoneOf,
} from "@dahab/shared";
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

const query = z.object({
  governorate: z.enum(GOVERNORATE_CODES).optional(),
  zone: z.enum(ZONE_CODES).optional(),
});

export function areaExports(app: App, exporter: Exporter, areas: AreasService): void {
  exporter.route(app, {
    name: "areas",
    permissions: ["branches.read"],
    query,
    filters: ({ governorate, zone }) => [
      ["المحافظة", governorate && GOVERNORATES[governorate]],
      ["الموقع", zone && ZONE_NAMES[zone]],
    ],
    read: async (actor, { governorate, zone }) => {
      const shown = (await areas.list(actor)).filter(
        (area) =>
          (!governorate || area.governorate === governorate) &&
          (!zone || zoneOf(area.isCenter) === zone),
      );
      return { title: "المناطق", sheets: [sheet("المناطق", LIST, shown)] };
    },
  });
}
