/** ملفات النقل: القوالب الخمسة، والمرفوض من كل ملف كما كُتب ومعه سببه */
import {
  OPENING_FILE_LABELS,
  type OpeningFileKind,
  type OpeningRowShown,
  openingRowsQuery,
  openingTemplate,
  type Permission,
} from "@dahab/shared";
import { z } from "zod";
import { type Column, type ExportDocument, sheet } from "../../exports/document.ts";
import type { Exporter } from "../../exports/exporter.ts";
import type { App } from "../../http/module.ts";
import type { Openings } from "./openings.service.ts";

const ONLY_LABELS = {
  refused: "المرفوضة",
  missing: "الغائبة عن المسح",
  repriced: "أجرتها غير السعر الجديد",
} as const;
/** ما يسعه عرض الورقة. الباقي في Excel */
const PRINTED = 6;

export function openingExports(
  app: App,
  exporter: Exporter,
  openings: Openings,
  sees: [Permission, ...Permission[]],
): void {
  exporter.route(app, {
    name: "opening-rows",
    permissions: sees,
    hasPhones: true,
    query: openingRowsQuery.omit({ after: true }).extend({ id: z.coerce.number().int() }),
    filters: ({ only }) => (only ? [["المعروض", ONLY_LABELS[only]]] : []),
    read: async (actor, { id, kind, only }, limit) => {
      const rows = await openings.rows(actor, id, { kind, only, after: 0 }, limit + 1);
      const title = `${OPENING_FILE_LABELS[kind]} في ملف النقل`;
      return { title, sheets: [sheet("الأسطر", columnsOf(kind), rows)] };
    },
  });
}

const columnsOf = (kind: OpeningFileKind): Column<OpeningRowShown>[] => [
  { label: "السطر", kind: "number", width: 8, value: ({ line }) => line },
  ...openingTemplate(kind).headers.map((label, i) => ({
    ...{ label, excelOnly: i >= PRINTED },
    value: ({ cells }: OpeningRowShown) => cells[i] || null,
  })),
  ...(kind === "shipments"
    ? [
        { label: "رقمها عندنا", kind: "code" as const, value: (r: OpeningRowShown) => r.number },
        {
          ...{ label: "أجرتها بالسعر الجديد", kind: "number" as const },
          value: (r: OpeningRowShown) => r.price,
        },
      ]
    : []),
  { label: "سبب الرفض", width: 40, value: ({ problem }) => problem },
];

export function templateOf(kind: OpeningFileKind): ExportDocument {
  const { note, headers, sample } = openingTemplate(kind);
  const columns: Column<string[]>[] = headers.map((label, i) => ({
    label,
    value: (cells) => cells[i] || null,
  }));
  return {
    title: OPENING_FILE_LABELS[kind],
    about: [["كيف يُملأ", note]],
    // المثال في ورقة وحده، فلا يُرفع مع البيانات
    sheets: [sheet(OPENING_FILE_LABELS[kind], columns, []), sheet("مثال", columns, [sample])],
  };
}
