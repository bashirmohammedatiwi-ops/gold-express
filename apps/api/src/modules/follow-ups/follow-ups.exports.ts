/** ملف قائمة المتابعة، ولوحة فريقها */
import {
  CALL_PARTIES,
  FOLLOW_UPS,
  type FollowUp,
  type FollowUpBoard,
  followUpBoardQuery,
  followUpListQuery,
  reasonShown,
  STATUS_LABELS,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import type { FollowUpBoards } from "./follow-up-board.service.ts";
import type { FollowUpQueue } from "./follow-up-queue.service.ts";

const TASKS: Column<FollowUp>[] = [
  { label: "السبب", value: (f) => FOLLOW_UPS[f.kind] },
  { label: "رقم الشحنة", kind: "code", value: (f) => f.number },
  { label: "الفرع", value: (f) => f.branchName },
  { label: "التاجر", value: (f) => f.merchantName },
  { label: "الزبون", value: (f) => f.recipientName },
  { label: "المنطقة", value: (f) => f.areaName },
  { label: "حالها", value: (f) => STATUS_LABELS[f.status] },
  { label: "المندوب", value: (f) => f.courierName },
  { label: "زياراتها", kind: "number", value: (f) => f.attempts },
  { label: "آخر سبب", value: reasonShown },
  { label: "نتصل بمن", value: (f) => CALL_PARTIES[f.party] },
  { label: "بلا رد", kind: "number", value: (f) => f.unanswered },
  { label: "موعد الاتصال", kind: "moment", value: (f) => f.nextAt },
  { label: "يتابعها الآن", value: (f) => f.holderName },
  { label: "دخلت القائمة", kind: "moment", value: (f) => f.openedAt, excelOnly: true },
];
const TEAM: Column<FollowUpBoard["team"][number]>[] = [
  { label: "الموظف", value: (p) => p.name },
  { label: "أنهى", kind: "number", value: (p) => p.done, total: true },
  { label: "بموعد أو عنوان", kind: "number", value: (p) => p.saved, total: true },
  { label: "اتصالاته", kind: "number", value: (p) => p.calls, total: true },
];

export function followUpExports(
  app: App,
  exporter: Exporter,
  queue: FollowUpQueue,
  boards: FollowUpBoards,
): void {
  exporter.route(app, {
    name: "follow-ups",
    permissions: ["shipments.follow_up"],
    query: followUpListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["السبب", query.kind && FOLLOW_UPS[query.kind]],
      [
        "الانتظار",
        query.timing && (query.timing === "waiting" ? "تنتظر الآن" : "تنتظر أكثر من 30 دقيقة"),
      ],
      ["الفرع", named("branch", query.branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await queue.list(actor, query, maxRows);
      return {
        title: "مهام المتابعة",
        sheets: [sheet("مهام المتابعة", TASKS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "follow-up-board",
    permissions: ["shipments.follow_up"],
    query: followUpBoardQuery,
    filters: (query) => [["الفرع", named("branch", query.branchId)]],
    read: async (actor, { branchId }) => {
      const board = await boards.get(actor, branchId);
      return {
        title: "المتابعة اليوم",
        sheets: [
          facts("اليوم", [
            ["تنتظر الآن", board.waiting],
            ["تنتظر منذ نصف ساعة", board.untaken],
            ["انتهت اليوم", board.doneToday],
            ["مواعيد آخر 7 أيام", board.promises.total],
            ["سُلّمت في موعدها", board.promises.kept],
          ]),
          sheet("الموظفون", TEAM, board.team),
        ],
      };
    },
  });
}
