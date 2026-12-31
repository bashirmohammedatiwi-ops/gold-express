/** ملفات نقل النقد: السجل، ووصل نقل واحد بعدّ الطرفين */
import {
  idParam,
  type Permission,
  type RemitBranch,
  TRANSFER_KIND_LABELS,
  TRANSFER_STATUS_LABELS,
  type Transfer,
  transferListQuery,
} from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../db/client.ts";
import { type Column, facts, sheet, UNTIL_COUNTED } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { App } from "../../http/module.ts";
import { countsSheet } from "../cash/counts-sheet.ts";
import { remitBranches } from "./remit-branches.ts";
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

const BRANCHES: Column<RemitBranch>[] = [
  { label: "الفرع", value: (b) => b.branchName },
  {
    label: "في صناديقه (د.ع)",
    kind: "number",
    value: (b) => b.boxes ?? UNTIL_COUNTED,
    total: true,
  },
  { label: "يبقى فيه (د.ع)", kind: "number", value: (b) => b.kept, total: true },
  {
    label: "المطلوب توريده (د.ع)",
    kind: "number",
    value: (b) => b.required ?? UNTIL_COUNTED,
    total: true,
  },
  { label: "حد النقد", value: (b) => (b.isOverLimit ? "تجاوزه" : null) },
  { label: "التوريد المفتوح", value: (b) => b.open && TRANSFER_STATUS_LABELS[b.open.status] },
  { label: "آخر توريد", kind: "moment", value: (b) => b.lastSentAt },
];

export const remitBranchesExport = (
  app: App,
  exporter: Exporter,
  db: Db,
  sees: [Permission, ...Permission[]],
): void =>
  exporter.route(app, {
    name: "remit-branches",
    permissions: sees,
    query: z.object({}),
    filters: () => [],
    read: async (actor) => ({
      title: "المطلوب توريده من الفروع",
      sheets: [sheet("الفروع", BRANCHES, await remitBranches(db, actor))],
      complete: true,
    }),
  });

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
            ["الشاهدان", t.witnesses.map(({ name }) => name).join("، ") || null],
            ["المستلم", t.receiverName],
            ["وصل (د.ع)", t.received],
            ["شهد على الفرق", t.acceptedByName],
            ["ملاحظة", t.note],
          ]),
          // قبل العدّ لا جدول، فورقة فئات فارغة تُظن عدّاً لم يُطبع
          ...(t.sendCounts.length > 0 ? [countsSheet("عدّ المرسل", t.sendCounts)] : []),
          ...(t.receiveCounts.length > 0 ? [countsSheet("عدّ المستلم", t.receiveCounts)] : []),
        ],
        complete: true,
      };
    },
  });
}
