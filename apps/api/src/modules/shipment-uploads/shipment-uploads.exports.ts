/** ملفات الرفع: المرفوض كما كان في ملفه ومعه السبب، ليصححه ويرفعه. ونموذج فارغ بأعمدتنا */
import { idParam, UPLOAD_FIELD_CODES, UPLOAD_FIELDS } from "@dahab/shared";
import { type Column, type ExportDocument, facts, sheet } from "../../exports/document.ts";
import type { MemberExporter } from "../../exports/member-exporter.ts";
import type { App } from "../../http/module.ts";
import type { ShipmentUploads } from "./shipment-uploads.service.ts";

type Refused = { cells: string[]; problem: string | null };

/** ما يكفي لمعرفة السطر في الورقة المطبوعة */
const PRINTED = ["phone", "name", "amount"];

export function uploadExports(app: App, exporter: MemberExporter, uploads: ShipmentUploads): void {
  exporter.route(app, {
    name: "my-upload",
    powers: ["shipments.create"],
    hasCustomers: true,
    query: idParam,
    read: async (member, { id }) => {
      const { upload, refused } = await uploads.refusedOf(member, id);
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
