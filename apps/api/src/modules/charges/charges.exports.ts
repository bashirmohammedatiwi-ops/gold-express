/** ملفات التحميل: القائمة، وورقة الإجراء التي يوقّعها الموظف */
import {
  CHARGE_EVENTS,
  CHARGE_GROUNDS,
  CHARGE_STAGES,
  CHARGE_VIEWS,
  type Charge,
  type ChargeEvent,
  chargeListQuery,
  formatDateTime,
  idParam,
  instalmentCount,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { CHARGE_READERS } from "./charge-rules.ts";
import { listCharges, readCharge } from "./charge-view.ts";

const CHARGES: Column<Charge>[] = [
  { label: "الموظف", width: 20, value: (c) => c.userName },
  { label: "الفرع", value: (c) => c.branchName },
  { label: "القضية", kind: "number", value: (c) => c.caseId },
  { label: "ما نُسب إليه", value: (c) => CHARGE_GROUNDS[c.ground] },
  { label: "الحالة", value: (c) => CHARGE_STAGES[c.stage] },
  { label: "الخسارة (د.ع)", kind: "number", value: (c) => c.value },
  { label: "عليه (د.ع)", kind: "number", value: (c) => c.amount, total: true },
  { label: "سدد (د.ع)", kind: "number", value: (c) => c.paid, total: true },
  { label: "بقي (د.ع)", kind: "number", value: (c) => c.remaining, total: true },
  { label: "القسط (د.ع)", kind: "number", value: (c) => c.instalment, excelOnly: true },
  { label: "الموعد", kind: "moment", value: (c) => c.dueAt },
  { label: "بدأ", kind: "moment", value: (c) => c.openedAt },
];

const EVENTS: Column<ChargeEvent>[] = [
  { label: "متى", kind: "moment", value: (e) => e.at },
  { label: "ماذا", value: (e) => CHARGE_EVENTS[e.kind] },
  { label: "من", value: (e) => e.actorName ?? "النظام" },
  { label: "المبلغ (د.ع)", kind: "number", value: (e) => e.amount },
  { label: "الورقة", value: (e) => e.paper },
  { label: "ما كُتب", width: 40, value: (e) => e.note },
];

export function chargeExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    name: "charges",
    permissions: [...CHARGE_READERS],
    query: chargeListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["العرض", CHARGE_VIEWS[query.view]],
      ["الفرع", named("branch", query.branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await listCharges(db, actor, query, maxRows);
      return {
        title: "تحميل الموظفين",
        sheets: [sheet("التحميل", CHARGES, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "charge",
    kind: "document",
    // صاحب الإجراء يأخذ ورقته، والقاعدة تحجب عنه غيرها
    permissions: "own",
    query: idParam,
    read: async (actor, { id }) => {
      const charge = await readCharge(db, actor, id);
      const { amount, instalment, dueAt } = charge;
      return {
        title: `إجراء تحميل ${charge.userName}`,
        sheets: [
          facts("القرار", [
            ["الموظف", charge.userName],
            ["الفرع", charge.branchName ?? "الإدارة العامة"],
            ["القضية", charge.caseId],
            [amount === null ? "ما نُسب إليه" : "ما ثبت", CHARGE_GROUNDS[charge.ground]],
            ["السبب والدليل", charge.reason],
            ["الحالة", CHARGE_STAGES[charge.stage]],
            ["المبلغ (د.ع)", amount],
            ["أجره في الشهر (د.ع)", charge.monthlyWage],
            ["القسط (د.ع)", instalment],
            ["عدد الأقساط", amount && instalment && instalmentCount(amount, instalment)],
            ["بقي (د.ع)", amount && charge.remaining],
            ["الموعد", dueAt && formatDateTime(dueAt)],
            ["توقيع الموظف", ""],
          ]),
          sheet("ما حدث", EVENTS, charge.events),
        ],
      };
    },
  });
}
