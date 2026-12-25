/** ملفات الأسعار المتفق عليها: القائمة، واتفاق واحد، وأقل سعر مسموح */
import {
  AGREEMENT_STATE_LABELS,
  type Agreement,
  agreementListQuery,
  agreementPeriod,
  formatDateTime,
  GOVERNORATES,
  idText,
  type PriceFloor,
  rateDestination,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { zoneName } from "../areas/areas.service.ts";
import type { AgreementsService } from "./agreements.service.ts";
import type { PriceFloorsService } from "./price-floors.service.ts";

const EVERY_BRANCH = "كل الفروع";
const SHOWN = {
  all: undefined,
  pending: "تنتظر الموافقة",
  ending: "تنتهي قريباً",
  below_floor: "تحت أقل سعر مسموح",
};

type Rate = Agreement["rates"][number];
const RATE: Column<Rate>[] = [
  { label: "من فرع", value: (r) => r.originBranchName ?? EVERY_BRANCH },
  { label: "إلى", width: 26, value: rateDestination },
  { label: "الأجرة (د.ع)", kind: "number", value: (r) => r.fee },
];

const FLOOR_TARGET: Column<PriceFloor>[] = [
  { label: "النوع", value: (f) => (f.kind === "return" ? "أجرة الراجع" : "التوصيل") },
  { label: "من فرع", value: (f) => f.originBranchName ?? EVERY_BRANCH },
  {
    label: "المحافظة",
    value: (f) => (f.governorate ? GOVERNORATES[f.governorate] : "كل المحافظات"),
  },
  { label: "الموقع", value: (f) => (f.isCenter === null ? null : zoneName(f.isCenter)) },
];

/** سطر لكل سعر، فيُفلتر الملف بالوجهة وبالتاجر */
interface Line {
  agreement: Agreement;
  rate: Rate;
}
const LIST: Column<Line>[] = [
  { label: "التاجر", value: ({ agreement }) => agreement.merchantName },
  { label: "المتجر", value: ({ agreement }) => agreement.storeName ?? "كل متاجره" },
  { label: "الفرع", width: 14, value: ({ agreement }) => agreement.branchName },
  { label: "الحالة", width: 14, value: ({ agreement }) => AGREEMENT_STATE_LABELS[agreement.state] },
  { label: "المدة", width: 28, value: ({ agreement }) => agreementPeriod(agreement) },
  ...RATE.map(({ value, ...column }) => ({ ...column, value: ({ rate }: Line) => value(rate) })),
  {
    label: "أجرة الراجع (د.ع)",
    kind: "number",
    value: ({ agreement }) => agreement.returnFee,
    excelOnly: true,
  },
  { label: "أعدّه", value: ({ agreement }) => agreement.preparedByName, excelOnly: true },
  { label: "وافق عليه", value: ({ agreement }) => agreement.decidedByName, excelOnly: true },
];

export function agreementExports(
  app: App,
  exporter: Exporter,
  agreements: AgreementsService,
  floors: PriceFloorsService,
): void {
  exporter.route(app, {
    name: "agreements",
    permissions: ["prices.read"],
    query: agreementListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["المعروض", SHOWN[query.show]],
      ["التاجر", named("merchant", query.merchantId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await agreements.list(actor, query, maxRows);
      const lines = items.flatMap((agreement) =>
        agreement.rates.map((rate) => ({ agreement, rate })),
      );
      return {
        title: "الأسعار المتفق عليها",
        sheets: [sheet("الأسعار", LIST, lines)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "agreement",
    permissions: ["prices.read"],
    query: z.object({ id: idText }),
    read: async (actor, { id }) => {
      const agreement = await agreements.file(actor, id);
      return {
        title: `اتفاق ${agreement.storeName ?? agreement.merchantName}`,
        sheets: [
          facts("الاتفاق", [
            ["التاجر", agreement.merchantName],
            ["المتجر", agreement.storeName ?? "كل متاجره"],
            ["الحالة", AGREEMENT_STATE_LABELS[agreement.state]],
            ["المدة", agreementPeriod(agreement)],
            ["أجرة الراجع (د.ع)", agreement.returnFee ?? "القاعدة العامة"],
            ["سبب الاتفاق", agreement.reason],
            ["أعدّه", agreement.preparedByName],
            ["وقت الإعداد", formatDateTime(agreement.preparedAt)],
            ["صاحب القرار", agreement.decidedByName],
            ["وقت القرار", agreement.decidedAt && formatDateTime(agreement.decidedAt)],
            ["ملاحظة القرار", agreement.decisionNote],
          ]),
          sheet("الأسعار", RATE, agreement.rates),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "price-floors",
    permissions: ["prices.read"],
    query: z.object({}),
    read: async (actor) => {
      const rows = await floors.list(actor);
      return {
        title: "أقل سعر مسموح",
        sheets: [
          sheet(
            "أقل سعر",
            [
              ...FLOOR_TARGET,
              { label: "أقل أجرة (د.ع)", kind: "number", width: 16, value: (f) => f.minFee },
            ],
            rows,
          ),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "floor-requests",
    permissions: ["prices.read"],
    query: z.object({}),
    read: async (actor) => {
      const rows = await floors.listRequests(actor);
      return {
        title: "حدود تنتظر الموافقة",
        sheets: [
          sheet(
            "تنتظر الموافقة",
            [
              ...FLOOR_TARGET,
              { label: "الحد الآن (د.ع)", kind: "number", width: 16, value: (f) => f.currentFee },
              { label: "المطلوب (د.ع)", kind: "number", width: 16, value: (f) => f.minFee },
              { label: "طلبه", width: 24, value: (f) => f.preparedByName },
            ],
            rows,
          ),
        ],
      };
    },
  });
}
