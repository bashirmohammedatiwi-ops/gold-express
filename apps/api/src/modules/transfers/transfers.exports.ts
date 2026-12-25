/** ملفات نقل النقد: السجل، ووصل نقل واحد بعدّ الطرفين */
import {
  idParam,
  type Permission,
  TRANSFER_KIND_LABELS,
  TRANSFER_STATUS_LABELS,
  type Transfer,
  transferListQuery,
} from "@dahab/shared";
import { type Column, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { countsSheet } from "../cash/counts-sheet.ts";
import type { TransfersService } from "./transfers.service.ts";

const TRANSFERS: Column<Transfer>[] = [
  { label: "الرقم", kind: "number", width: 10, value: (t) => t.id },
  { label: "النوع", value: (t) => TRANSFER_KIND_LABELS[t.kind] },
  { label: "الفرع", width: 14, value: (t) => t.branchName },
  { label: "الحالة", value: (t) => TRANSFER_STATUS_LABELS[t.status] },
  { label: "المطلوب (د.ع)", kind: "number", value: (t) => t.required, total: true },
  { label: "أُرسل (د.ع)", kind: "number", value: (t) => t.sent, total: true },
  { label: "وصل (د.ع)", kind: "number", value: (t) => t.received, total: true },
  { label: "المرسل", value: (t) => t.senderName },
  { label: "يحمله", value: (t) => t.carrierName, excelOnly: true },
  { label: "الختم", kind: "code", value: (t) => t.seal, excelOnly: true },
  { label: "المستلم", value: (t) => t.receiverName },
  { label: "خرج", kind: "moment", value: (t) => t.sentAt },
  { label: "وصل في", kind: "moment", value: (t) => t.receivedAt },
];

export function transferExports(
  app: App,
  exporter: Exporter,
  transfers: TransfersService,
  sees: [Permission, ...Permission[]],
): void {
  exporter.route(app, {
    name: "cash-transfers",
    permissions: sees,
    query: transferListQuery.omit({ cursor: true }),
    filters: (query) => [
      ["الفرع", named("branch", query.branchId)],
      ["النوع", query.kind && TRANSFER_KIND_LABELS[query.kind]],
      ["الحالة", query.open === undefined ? undefined : query.open ? "لم ينتهِ" : "انتهى"],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await transfers.list(actor, query, maxRows);
      return {
        title: "نقل النقد",
        sheets: [sheet("النقل", TRANSFERS, items)],
        complete: nextCursor === null,
      };
    },
  });
  exporter.route(app, {
    name: "cash-transfer",
    kind: "document",
    permissions: sees,
    query: idParam,
    filters: () => [],
    read: async (actor, { id }) => {
      const t = await transfers.get(actor, id);
      return {
        title: `${TRANSFER_KIND_LABELS[t.kind]} رقم ${t.id}`,
        stamp: t.sentAt === null ? "مسودة" : null,
        sheets: [
          facts("النقل", [
            ["الفرع", t.branchName],
            ["الحالة", TRANSFER_STATUS_LABELS[t.status]],
            ["اعتمده", t.approvedByName],
            ["المرسل", t.senderName],
            ["المطلوب (د.ع)", t.required],
            ["أُرسل (د.ع)", t.sent],
            ["رقم الختم", t.seal],
            ["يحمله", t.carrierName],
            ["الشاهدان", t.witnesses.map(({ name }) => name).join("، ")],
            ["المستلم", t.receiverName],
            ["وصل (د.ع)", t.received],
            ["شهد على الفرق", t.acceptedByName],
            ["ملاحظة", t.note],
          ]),
          countsSheet("عدّ المرسل", t.sendCounts),
          countsSheet("عدّ المستلم", t.receiveCounts),
        ],
        complete: true,
      };
    },
  });
}
