/** ملفات الرفع: المرفوض كما كان في ملفه ومعه السبب، ليصححه ويرفعه. وسجل الملفات، ونموذج فارغ بأعمدتنا */
import {
  idParam,
  UPLOAD_FIELD_CODES,
  UPLOAD_FIELDS,
  type UploadLogRow,
  uploadLogQuery,
} from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import type { Content } from "../../exports/definition.ts";
import { type Column, type ExportDocument, facts, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import { named } from "../../exports/filters.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import type { Actor } from "../../lib/actor.ts";
import type { Member } from "../../lib/member.ts";
import type { ShipmentUploads } from "./shipment-uploads.service.ts";
import { uploadLog } from "./upload-view.ts";
import type { Uploader } from "./uploader.ts";

type Refused = { cells: string[]; problem: string | null };

/** ما يكفي لمعرفة السطر في الورقة المطبوعة */
const PRINTED = ["phone", "name", "amount"];

async function resultOf(uploads: ShipmentUploads, by: Uploader, id: number): Promise<Content> {
  const { upload, refused } = await uploads.refusedOf(by, id);
  const printed = upload.columns
    .filter(({ field }) => PRINTED.includes(field))
    .map(({ column }) => column);
  const columns: Column<Refused>[] = [
    ...upload.headers.map((label, i) => ({
      ...{ label, value: ({ cells }: Refused) => cells[i] || null },
      excelOnly: !printed.includes(i),
    })),
    { label: "سبب الرفض", width: 40, value: ({ problem }) => problem },
  ];
  return {
    title: `نتيجة ملف ${upload.name}`,
    sheets: [
      sheet("المرفوضة", columns, refused),
      facts("ملخص الرفع", [
        ["الملف", upload.name],
        ["التاجر", upload.merchantName],
        ["المتجر", upload.storeName],
        ["رفعه", upload.byName],
        ["أسطر الملف", upload.rows],
        ["أُنشئت", upload.created],
        ["جاهزة ولم تُنشأ", upload.ready],
        ["تشبه شحنات أخرى", upload.doubtful],
        ["مرفوضة", upload.refused],
      ]),
    ],
  };
}

export function uploadExports(
  app: App,
  exporter: MemberExporter,
  byOf: (member: Member) => Uploader,
  uploads: ShipmentUploads,
): void {
  exporter.route(app, {
    name: "my-upload",
    powers: ["shipments.create"],
    isReturned: true,
    query: idParam,
    read: (member, { id }) => resultOf(uploads, byOf(member), id),
  });
}

const LOG: Column<UploadLogRow>[] = [
  { label: "الملف", width: 24, value: (r) => r.name },
  { label: "رُفع", kind: "moment", value: (r) => r.createdAt },
  { label: "التاجر", value: (r) => r.merchantName },
  { label: "المتجر", value: (r) => r.storeName, excelOnly: true },
  { label: "الفرع", width: 14, value: (r) => r.branchName },
  { label: "رفعه", value: (r) => r.byName },
  { label: "من", width: 12, value: (r) => (r.isByMerchant ? "تطبيق التاجر" : "النظام") },
  { label: "أسطره", kind: "number", value: (r) => r.rows, total: true },
  { label: "أُنشئت", kind: "number", value: (r) => r.created, total: true },
  { label: "لم تُنشأ", kind: "number", value: (r) => r.ready + r.doubtful, total: true },
  { label: "مرفوضة", kind: "number", value: (r) => r.refused, total: true },
];

export function staffUploadExports(
  app: App,
  exporter: Exporter,
  byOf: (actor: Actor) => Uploader,
  uploads: ShipmentUploads,
  db: Db,
): void {
  exporter.route(app, {
    name: "shipment-upload",
    kind: "customers",
    permissions: ["shipments.write"],
    query: idParam,
    read: (actor, { id }) => resultOf(uploads, byOf(actor), id),
  });
  exporter.route(app, {
    name: "shipment-uploads",
    permissions: ["shipments.write"],
    query: uploadLogQuery.omit({ cursor: true }),
    filters: ({ branchId, merchantId }) => [
      ["الفرع", named("branch", branchId)],
      ["التاجر", named("merchant", merchantId)],
    ],
    read: async (actor, query, maxRows) => {
      const { items, nextCursor } = await db.asActor(actor, (tx) =>
        uploadLog(tx, actor, query, maxRows),
      );
      return {
        title: "ملفات الشحنات",
        sheets: [sheet("الملفات", LOG, items)],
        complete: nextCursor === null,
      };
    },
  });
}

/** المثال في ورقة وحده، فلا يُرفع مع شحناته */
const EXAMPLE = [
  ...["07701234567", "علي حسن", "بغداد", "الكرادة", "شارع 62، قرب الجامع", "45000"],
  ...["1001", "", "", "1", "قميص", "يُتصل قبل الوصول"],
];
const COLUMNS: Column<string[]>[] = UPLOAD_FIELD_CODES.map((field, i) => ({
  label: UPLOAD_FIELDS[field],
  value: (cells) => cells[i] || null,
}));
export const uploadTemplate: ExportDocument = {
  title: "نموذج شحنات",
  about: [
    ["اللازم", "هاتف الزبون والمحافظة والعنوان والمبلغ"],
    ["المبلغ", "كاملاً بالدينار، وفيه أجرة التوصيل. و0 للمدفوعة مسبقاً"],
    ["قيمة البضاعة", "لازمة إذا كان المبلغ 0 أو فوق 250,000"],
  ],
  sheets: [sheet("الشحنات", COLUMNS, []), sheet("مثال", COLUMNS, [EXAMPLE])],
};
