/** ملفات إقفال النقد: السجل، ومحضر إقفال واحد بكل عدّ فيه */
import {
  type CashClosing,
  CLOSING_ANSWER_LABELS,
  type ClosingRow,
  closingListQuery,
  DESK_STATE_LABELS,
  type DeskRow,
  deskQuery,
  idParam,
  NOTES,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { ClosingsService } from "./closings.service.ts";
import { cashDesk } from "./desk.ts";

const CLOSINGS: Column<ClosingRow>[] = [
  { label: "المندوب", value: (c) => c.courierName },
  { label: "الفرع", width: 14, value: (c) => c.branchName },
  { label: "المحاسب", value: (c) => c.cashierName },
  { label: "أُقفل في", kind: "moment", value: (c) => c.closedAt },
  { label: "شحنات", kind: "number", value: (c) => c.shipments, total: true },
  { label: "قبض (د.ع)", kind: "number", value: (c) => c.owed, total: true },
  { label: "عمولته", kind: "number", value: (c) => c.commission, total: true },
  { label: "المعدود", kind: "number", value: (c) => c.counted, total: true },
  { label: "الفرق", kind: "number", value: (c) => c.difference, total: true },
];
const DESK: Column<DeskRow>[] = [
  { label: "المندوب", value: (c) => c.courierName },
  { label: "حالته", value: (c) => DESK_STATE_LABELS[c.state] },
  { label: "أُقفل في", kind: "moment", value: (c) => c.closedAt },
  { label: "المعدود (د.ع)", kind: "number", value: (c) => c.counted, total: true },
  { label: "الفرق (د.ع)", kind: "number", value: (c) => c.difference, total: true },
];

type NoteRow = { note: number; counts: number[] };
const notesSheet = ({ counts }: CashClosing) =>
  sheet<NoteRow>(
    "العدّ",
    [
      { label: "الفئة", kind: "number", value: ({ note }) => note },
      ...counts.map(
        ({ countedByName }, index): Column<NoteRow> => ({
          label: `العدّ ${index + 1}، ${countedByName}`,
          kind: "number",
          width: 26,
          value: ({ counts: of }) => of[index] ?? 0,
        }),
      ),
    ],
    NOTES.map((note) => ({ note, counts: counts.map(({ notes }) => notes[`${note}`] ?? 0) })),
  );

export function cashExports(app: App, exporter: Exporter, db: Db, closings: ClosingsService): void {
  exporter.route(app, {
    name: "cash-desk",
    permissions: ["cash.receive", "couriers.supervise", "money.read"],
    query: deskQuery,
    filters: ({ branchId }) => [["الفرع", named("branch", branchId)]],
    read: async (actor, { branchId }) => ({
      title: "نقد المندوبين اليوم",
      sheets: [sheet("المندوبون", DESK, await cashDesk(db, actor, branchId))],
      complete: true,
    }),
  });
  exporter.route(app, {
    name: "cash-closings",
    permissions: ["cash.receive", "couriers.supervise", "money.read"],
    query: closingListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["الفرع", named("branch", query.branchId)],
      ["المندوب", named("user", query.courierId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await closings.list(actor, query, maxRows);
      return {
        title: "إقفال نقد المندوبين",
        sheets: [sheet("الإقفالات", CLOSINGS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "cash-closing",
    permissions: ["cash.receive", "couriers.supervise", "money.read"],
    query: idParam,
    filters: () => [],
    read: async (actor, { id }) => {
      const c = await closings.get(actor, id);
      return {
        title: `إقفال نقد ${c.courierName}`,
        sheets: [
          facts("الإقفال", [
            ["المندوب", c.courierName],
            ["الفرع", c.branchName],
            ["المحاسب", c.cashierName],
            ["عدد الشحنات", c.shipments],
            ["قبض (د.ع)", c.owed],
            ["عمولته (د.ع)", c.commission],
            ["المطلوب (د.ع)", c.expected],
            ["المعدود (د.ع)", c.counted],
            ["الفرق (د.ع)", c.difference],
            ["جواب المندوب", c.answer && CLOSING_ANSWER_LABELS[c.answer]],
            ["حضر الإقفال", c.witnessName],
            ["ملاحظة", c.note],
          ]),
          notesSheet(c),
        ],
        complete: true,
      };
    },
  });
}
