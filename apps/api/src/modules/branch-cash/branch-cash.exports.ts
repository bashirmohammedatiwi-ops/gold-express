/** ملفات نقد الفرع: الجرد، والحركات وملاحظات المدير عليها، وإقفالات الأيام */
import {
  type BoxCheck,
  type BoxFlag,
  type BoxMove,
  type BranchDay,
  boxCheckListQuery,
  boxFlagListQuery,
  boxMoveListQuery,
  branchDayListQuery,
  DAY_SUM_LABELS,
  type DaySums,
  ENTRY_KINDS,
  formatDate,
} from "@dahab/shared";
import type { z } from "zod";
import { type Column, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { BoxChecksService } from "./box-checks.service.ts";
import type { BoxFlagsService } from "./box-flags.service.ts";
import type { BranchDaysService } from "./branch-days.service.ts";

const CHECKS: Column<BoxCheck>[] = [
  { label: "الصندوق", value: (c) => c.ownerName },
  { label: "الفرع", width: 14, value: (c) => c.branchName },
  { label: "متى", kind: "moment", value: (c) => c.checkedAt },
  { label: "في الدفتر (د.ع)", kind: "number", value: (c) => c.expected },
  { label: "المعدود (د.ع)", kind: "number", value: (c) => c.counted },
  { label: "الفرق (د.ع)", kind: "number", value: (c) => c.difference, total: true },
  { label: "ملاحظة", width: 30, value: (c) => c.note },
  { label: "أُلغي", kind: "moment", value: (c) => c.undone?.at ?? null },
  { label: "ألغاه", value: (c) => c.undone?.byName ?? null },
  { label: "سبب الإلغاء", width: 30, value: (c) => c.undone?.note ?? null },
];
const MOVES: Column<BoxMove>[] = [
  { label: "الرقم", kind: "number", width: 12, value: (m) => m.entryId },
  { label: "متى", kind: "moment", value: (m) => m.at },
  { label: "الحركة", width: 24, value: (m) => ENTRY_KINDS[m.kind] },
  { label: "الصندوق", value: (m) => m.boxOwnerName },
  { label: "المبلغ (د.ع)", kind: "number", value: (m) => m.amount, total: true },
  { label: "نفذها", value: (m) => m.actorName },
  { label: "ملاحظة", width: 30, value: (m) => m.note },
];
const FLAGS: Column<BoxFlag>[] = [
  { label: "الحركة", kind: "number", width: 12, value: (f) => f.entryId },
  { label: "الفرع", width: 14, value: (f) => f.branchName },
  { label: "المبلغ (د.ع)", kind: "number", value: (f) => f.amount, total: true },
  { label: "ملاحظة المدير", width: 30, value: (f) => f.reason },
  { label: "التوضيح", width: 30, value: (f) => f.explanation },
  { label: "وضّحها", value: (f) => f.explainedByName },
  { label: "أغلقها", value: (f) => f.clearedByName },
];
const DAYS: Column<BranchDay>[] = [
  { label: "الفرع", width: 14, value: (d) => d.branchName },
  { label: "اليوم", value: (d) => formatDate(d.day) },
  ...(Object.keys(DAY_SUM_LABELS) as (keyof DaySums)[]).map(
    (part): Column<BranchDay> => ({
      label: DAY_SUM_LABELS[part],
      kind: "number",
      value: ({ sums }) => sums[part],
    }),
  ),
  { label: "اعتمده", value: (d) => d.closedByName },
  { label: "منقطعون", kind: "number", value: (d) => d.absent },
];

interface Services {
  checks: BoxChecksService;
  flags: BoxFlagsService;
  days: BranchDaysService;
}

export function branchCashExports(app: App, exporter: Exporter, services: Services): void {
  const { checks, flags, days } = services;
  exporter.route(app, {
    name: "box-checks",
    permissions: ["cash.receive", "cash.approve", "money.read"],
    query: boxCheckListQuery.omit({ cursor: true }),
    filters: (query) => [["الفرع", named("branch", query.branchId)]],
    read: async (actor, query, maxRows) =>
      listed("جرد الصناديق", CHECKS, await checks.list(actor, query, maxRows)),
  });
  exporter.route(app, {
    name: "box-moves",
    permissions: ["money.read"],
    query: boxMoveListQuery.omit({ cursor: true }),
    filters: (query) => [["الفرع", named("branch", query.branchId)]],
    read: async (actor, query, maxRows) =>
      listed("حركات صناديق الفرع", MOVES, await flags.moves(actor, query, maxRows)),
  });
  exporter.route(app, {
    name: "box-flags",
    permissions: ["cash.receive", "cash.approve", "money.read"],
    query: boxFlagListQuery.omit({ cursor: true }),
    filters: (query: z.output<typeof boxFlagListQuery>) => [
      ["الفرع", named("branch", query.branchId)],
      ["الحالة", query.open === undefined ? undefined : query.open ? "مفتوحة" : "مغلقة"],
    ],
    read: async (actor, query, maxRows) =>
      listed("ملاحظات على النقد", FLAGS, await flags.list(actor, query, maxRows)),
  });
  exporter.route(app, {
    name: "branch-days",
    permissions: ["cash.receive", "cash.approve", "money.read"],
    query: branchDayListQuery.omit({ cursor: true }),
    filters: (query) => [["الفرع", named("branch", query.branchId)]],
    read: async (actor, query, maxRows) =>
      listed("أيام الفروع المنتهية", DAYS, await days.list(actor, query, maxRows)),
  });
}

const listed = <T>(
  title: string,
  columns: Column<T>[],
  { items, nextCursor }: { items: T[]; nextCursor: number | null },
) => ({ title, sheets: [sheet(title, columns, items)], complete: nextCursor === null });
