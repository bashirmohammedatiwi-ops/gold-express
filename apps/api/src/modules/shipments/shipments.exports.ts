/** ملفات الشحنات: القائمة، وملف شحنة واحدة */
import {
  eventReason,
  FEE_SOURCE_LABELS,
  GOVERNORATES,
  moneyText,
  numberParam,
  type Shipment,
  type ShipmentEvent,
  STATUS_LABELS,
  shipmentChanges,
  shipmentColumnsText,
  shipmentEventLabel,
  shipmentFiltersQuery,
  shipmentHolder,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, facts, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import { ALL_COLUMNS, chosenColumns, describeConditions } from "./shipment-list-file.ts";
import { movesSheet } from "./shipment-moves.ts";
import type { ShipmentReader } from "./shipment-reader.service.ts";

const EVENTS: Column<ShipmentEvent>[] = [
  { label: "الوقت", kind: "moment", value: (e) => e.at },
  { label: "ما حدث", width: 24, value: shipmentEventLabel },
  { label: "من", value: (e) => (e.isCover ? `${e.actorName} (يغطي الفرع)` : e.actorName) },
  { label: "الفرع", width: 16, value: (e) => e.branchName },
  {
    label: "التفاصيل",
    width: 40,
    value: (e) =>
      [
        eventReason(e),
        e.note,
        ...shipmentChanges(e.details).map((c) => `${c.label}: ${c.before} صار ${c.after}`),
      ]
        .filter(Boolean)
        .join("، "),
  },
];

const details = (s: Shipment) =>
  facts("بيانات الشحنة", [
    ["الحالة", STATUS_LABELS[s.status]],
    ["بعهدة", shipmentHolder(s)],
    ["التاجر", s.merchantName],
    ["المتجر", s.storeName],
    ["وصل التاجر", s.reference],
    ["رقمها القديم", s.oldNumber],
    ["من فرع", s.originBranchName],
    ["إلى فرع", s.destinationBranchName],
    ["الزبون", s.recipientName],
    ["الهاتف", s.recipientPhone],
    ["العنوان", `${GOVERNORATES[s.governorate]}، ${s.areaName ?? "بلا منطقة"}، ${s.address}`],
    ["المبلغ المطلوب من الزبون (د.ع)", s.codAmount ?? UNTIL_COUNTED],
    ["أين مالها", moneyText(s.money)],
    ["أجرة التوصيل (د.ع)", s.fee],
    ["مصدر الأجرة", s.pricing && FEE_SOURCE_LABELS[s.pricing.source]],
    ["قيمة البضاعة المعلنة (د.ع)", s.declaredValue],
    ["البضاعة", s.description],
    ["القطع", s.pieces],
    ["فتح الطرد قبل الدفع", s.allowOpen ? "يُسمح" : "لا يُسمح"],
    ["ملاحظة للمندوب", s.notes],
  ]);

export function shipmentExports(app: App, exporter: Exporter, reader: ShipmentReader): void {
  exporter.route(app, {
    name: "shipments",
    kind: "customers",
    hasPhones: true,
    permissions: ["shipments.read"],
    query: shipmentFiltersQuery.extend({
      columns: shipmentColumnsText.optional(),
      /** ومعها ورقة بكل ما حدث لكل شحنة */
      moves: z.stringbool().optional(),
    }),
    filters: ({ columns: _, moves: __, ...filters }) => describeConditions(filters),
    read: async (actor, { columns, moves, ...query }, maxRows) => {
      const { items, nextCursor } = await reader.list(actor, query, maxRows);
      const listed = sheet("الشحنات", columns ? chosenColumns(columns) : ALL_COLUMNS, items);
      const complete = nextCursor === null;
      if (!moves || !complete) return { title: "الشحنات", sheets: [listed], complete };
      const room = maxRows - items.length;
      const happened = await reader.moves(
        actor,
        items.map(({ number }) => number),
        room + 1,
      );
      return {
        title: "الشحنات وحركتها",
        sheets: [listed, movesSheet(happened)],
        complete: happened.length <= room,
      };
    },
  });
  exporter.route(app, {
    name: "shipment",
    permissions: ["shipments.read"],
    query: numberParam,
    read: async (actor, { number }) => {
      const shipment = await reader.get(actor, number);
      return {
        title: `شحنة ${number}`,
        sheets: [details(shipment), sheet("ما حدث للشحنة", EVENTS, shipment.events)],
      };
    },
  });
}
