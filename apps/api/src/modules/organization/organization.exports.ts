/** ملفات الأقاليم والمحطات. ملف الفروع مع أرقامها في قسم اللوحة */
import {
  type BranchClosing,
  CLOSING_REASONS,
  type ClosingItem,
  idText,
  type ListedReason,
  type Region,
  STATION_KIND_LABELS,
  type Station,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { BranchClosingService } from "./branch-closing.ts";
import type { BranchesService } from "./branches.service.ts";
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

type Listed = ClosingItem & { reason: ListedReason };
const REASONS: Column<BranchClosing["reasons"][number]>[] = [
  { label: "ما يمنع الإغلاق", width: 34, value: ({ reason }) => CLOSING_REASONS[reason].label },
  { label: "العدد", kind: "number", value: ({ count }) => count },
  { label: "المبلغ (د.ع)", kind: "number", value: ({ amount }) => amount },
  { label: "كيف ينتهي", width: 44, value: ({ reason }) => CLOSING_REASONS[reason].how },
];
const LISTED: Column<Listed>[] = [
  { label: "السبب", width: 28, value: ({ reason }) => CLOSING_REASONS[reason].label },
  { label: "ما هو", width: 28, value: ({ title }) => title },
  { label: "تفصيله", width: 34, value: ({ detail }) => detail },
  { label: "المبلغ (د.ع)", kind: "number", value: ({ amount }) => amount },
];

export function organizationExports(
  app: App,
  exporter: Exporter,
  {
    regions,
    stations,
    branches,
    closing,
  }: {
    regions: RegionsService;
    stations: StationsService;
    branches: BranchesService;
    closing: BranchClosingService;
  },
): void {
  exporter.route(app, {
    name: "branch-closing",
    permissions: ["branches.write"],
    query: z.object({ branchId: idText }),
    filters: ({ branchId }) => [["الفرع", named("branch", branchId)]],
    read: async (actor, { branchId }, maxRows) => {
      const { reasons } = await closing.read(actor, branchId);
      const listed: Listed[] = [];
      let isComplete = true;
      for (const { reason } of reasons) {
        if (reason === "shipments" || reason === "passing") continue;
        const { items, count } = await closing.items(actor, branchId, { reason, page: 1 }, maxRows);
        isComplete &&= items.length === count;
        listed.push(...items.map((item) => ({ ...item, reason })));
      }
      const branch = (await branches.list(actor)).find(({ id }) => id === branchId);
      return {
        title: `إغلاق ${branch?.name ?? "فرع"}`,
        sheets: [
          sheet("ما يمنع الإغلاق", REASONS, reasons),
          sheet("تفصيله بلا الشحنات", LISTED, listed.slice(0, maxRows)),
        ],
        complete: isComplete && listed.length <= maxRows,
      };
    },
  });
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
