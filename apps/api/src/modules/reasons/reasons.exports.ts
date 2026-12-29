import { FAILURE_REASONS, REASON_ACTIONS, REASON_KINDS, type Reason } from "@dahab/shared";
import { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import type { ReasonsService } from "./reasons.service.ts";

type Line = Reason & { main: string };
const COLUMNS: Column<Line>[] = [
  { label: "النوع", value: (r) => REASON_KINDS[r.kind] },
  { label: "السبب", width: 24, value: (r) => r.main },
  { label: "تفصيله", width: 24, value: (r) => (r.parentId === null ? null : r.label) },
  { label: "معناه", width: 20, value: (r) => r.code && FAILURE_REASONS[r.code] },
  { label: "يظهر", value: (r) => (r.isActive ? "نعم" : "لا") },
  {
    label: "ما يحدث بعده",
    width: 28,
    value: (r) => (r.code && r.parentId === null ? REASON_ACTIONS[r.action] : null),
  },
  {
    label: "بعد ساعات دوام",
    kind: "number",
    value: (r) => (r.action === "retry" ? r.waitHours : null),
  },
  { label: "كم مرة", kind: "number", value: (r) => (r.action === "retry" ? r.times : null) },
];

export function reasonsExport(app: App, exporter: Exporter, reasons: ReasonsService): void {
  exporter.route(app, {
    name: "reasons",
    permissions: ["branches.read"],
    query: z.object({}),
    filters: () => [],
    read: async (actor) => {
      const all = await reasons.list(actor);
      const labels = new Map(all.map((r) => [r.id, r.label]));
      const lines = all.map((r) => ({ ...r, main: labels.get(r.parentId ?? r.id) ?? r.label }));
      // كل تفصيل بعد سببه
      lines.sort((a, b) => (a.parentId ?? a.id) - (b.parentId ?? b.id) || a.id - b.id);
      return { title: "أسباب عدم التسليم والتأجيل", sheets: [sheet("الأسباب", COLUMNS, lines)] };
    },
  });
}
