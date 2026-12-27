/** ملفات بضاعة الشركة: القائمة، وملف كل واحدة ومعه محضر إتلافها، ووصل من اشتراها */
import {
  type CompanyGoods,
  type CompanyGoodsFile,
  companyGoodsQuery,
  formatDateTime,
  GOODS_ACTIONS,
  GOODS_DECISION_STATUSES,
  GOODS_KINDS,
  GOODS_STATUSES,
  GOODS_STEPS,
  GOODS_VIEW_LABELS,
  type GoodsAction,
  type GoodsDecision,
  idParam,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import { type Column, type Fact, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { AppError } from "../../lib/errors.ts";
import { GOODS_READERS } from "./goods-rules.ts";
import { goodsFile, listCompanyGoods } from "./goods-view.ts";

const COLUMNS: Column<CompanyGoods>[] = [
  { label: "رقم الشحنة", kind: "code", value: (g) => g.number },
  { label: "التاجر", width: 20, value: (g) => g.merchantName },
  { label: "كيف صارت لنا", width: 22, value: (g) => GOODS_KINDS[g.kind] },
  { label: "الحالة", value: (g) => GOODS_STATUSES[g.status] },
  { label: "فرع المصروف", value: (g) => g.branchName, excelOnly: true },
  { label: "المخزن", value: (g) => g.storeName },
  { label: "دفعنا عنها (د.ع)", kind: "number", value: (g) => g.cost, total: true },
  {
    label: "تحمله غيرنا (د.ع)",
    kind: "number",
    value: (g) => g.employeeBears + g.carrierBears,
    ...{ total: true, excelOnly: true },
  },
  { label: "القرار", value: ({ decision }) => decision && GOODS_ACTIONS[decision.action] },
  {
    label: "بيعت بـ (د.ع)",
    kind: "number",
    value: (g) => g.decision?.soldFor ?? null,
    total: true,
  },
  { label: "صارت لنا", kind: "moment", value: (g) => g.addedAt },
];

const HISTORY: Column<CompanyGoodsFile["history"][number]>[] = [
  { label: "متى", kind: "moment", value: (e) => e.at },
  { label: "ماذا", width: 24, value: (e) => GOODS_STEPS[e.step] },
  { label: "من", value: (e) => e.byName ?? "النظام" },
  { label: "ما كُتب", width: 40, value: (e) => e.note },
];

export function companyGoodsExports(app: App, exporter: Exporter, db: Db): void {
  exporter.route(app, {
    name: "company-goods",
    permissions: [...GOODS_READERS],
    query: companyGoodsQuery.omit({ cursor: true }),
    filters: (query) => [
      ["العرض", GOODS_VIEW_LABELS[query.view]],
      ["الفرع", named("branch", query.branchId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await listCompanyGoods(db, actor, query, maxRows);
      return {
        title: "بضاعة صارت للشركة",
        sheets: [sheet("البضاعة", COLUMNS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "goods-file",
    kind: "document",
    permissions: [...GOODS_READERS],
    query: idParam,
    read: async (actor, { id }) => {
      const goods = await goodsFile(db, actor, id);
      const { decision } = goods;
      return {
        title: `بضاعة الشحنة ${goods.number}`,
        sheets: [
          facts("البضاعة", [
            ["كيف صارت لنا", GOODS_KINDS[goods.kind]],
            ["المحتوى", goods.description],
            ["التاجر", goods.merchantName],
            ["الحالة", GOODS_STATUSES[goods.status]],
            ["المخزن", goods.storeName],
            ["القضية", goods.caseId],
            ["دفعنا عنها (د.ع)", goods.cost],
          ]),
          ...(decision ? [facts("القرار", decisionFacts(decision))] : []),
          sheet("ما حدث", HISTORY, goods.history),
        ],
      };
    },
  });
  exporter.route(app, {
    name: "goods-sale",
    kind: "document",
    permissions: [...GOODS_READERS],
    query: idParam,
    // يأخذه المشتري، فلا كلفتنا فيه ولا اسم التاجر
    read: async (actor, { id }) => {
      const { number, description, decision } = await goodsFile(db, actor, id);
      if (!decision?.soldFor) throw new AppError(409, "not_sold", "لم تُبع هذه البضاعة");
      return {
        title: `وصل بيع ${decision.id}`,
        sheets: [
          facts("البيع", [
            ["رقم الوصل", decision.id],
            ["البضاعة", description ?? `محتوى الشحنة ${number}`],
            ["المشتري", decision.buyerName],
            ["هاتفه", decision.buyerPhone],
            ["المبلغ (د.ع)", decision.soldFor],
            ["استلم المبلغ", decision.doneByName],
            ["التاريخ", decision.doneAt && formatDateTime(decision.doneAt)],
            ["توقيع المشتري", ""],
          ]),
        ],
      };
    },
  });
}

/** ورقة الإتلاف يوقّعها من أتلفها ومن شهد من خارج الفرع */
function decisionFacts(decision: GoodsDecision): Fact[] {
  const { action, doneAt } = decision;
  const about: Record<GoodsAction, Fact[]> = {
    sell: [
      ["أسعار السوق (د.ع)", decision.quotes.map((quote) => quote.toLocaleString("en")).join("، ")],
      ["السعر المقرر (د.ع)", decision.price],
      ["بيعت بـ (د.ع)", decision.soldFor],
    ],
    destroy: [
      ["الشاهد من خارج الفرع", decision.witnessedByName],
      ["توقيع من أتلفها", ""],
      ["توقيع الشاهد", ""],
    ],
  };
  return [
    ["القرار", GOODS_ACTIONS[action]],
    ["حالته", GOODS_DECISION_STATUSES[decision.status]],
    ["السبب", decision.note],
    ["اقترحه", decision.proposedByName],
    ["وافق عليه", decision.approvedBy.join("، ")],
    ["نفذه", decision.doneByName],
    ["متى", doneAt && formatDateTime(doneAt)],
    ...about[action],
  ];
}
