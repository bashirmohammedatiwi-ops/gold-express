/** يرسم ملفات التنزيل، والطويل منها أجزاء في ملف واحد مضغوط */
import { EXPORT_LIMITS } from "@dahab/shared";
import { zipSync } from "fflate";
import { inWorker, Turns } from "../lib/turns.ts";
import type { ExportFormat } from "./definition.ts";
import { type ExportDocument, facts, type Sheet } from "./document.ts";

/** ملفات تنتظر دورها في السيرفر الواحد */
const MAX_WAITING = 20;

export interface RenderedFile {
  bytes: Buffer;
  extension: ExportFormat | "zip";
}

export class Renderer {
  readonly #isTraining: boolean;
  readonly #turns = new Turns(MAX_WAITING, "تنزيلات كثيرة الآن. حاول بعد دقيقة");

  constructor(isTraining = false) {
    this.#isTraining = isTraining;
  }

  render(document: ExportDocument, format: ExportFormat): Promise<RenderedFile> {
    // سند من نسخة التدريب لا يُظن حقيقياً بعد طباعته
    const shown = this.#isTraining
      ? { ...document, title: `تدريب، بلا قيمة: ${document.title}` }
      : document;
    return this.#turns.take(() => renderAll(shown, format));
  }
}

async function renderAll(document: ExportDocument, format: ExportFormat): Promise<RenderedFile> {
  const parts = format === "xlsx" ? splitLong(document) : [];
  if (parts.length === 0) {
    return { bytes: await renderOne(document, format), extension: format };
  }
  // كل جزء في خيطه، فتعود ذاكرته قبل أن يبدأ الذي بعده
  const files: Record<string, Uint8Array> = {};
  for (const { name, part } of parts) files[`${name}.xlsx`] = await renderOne(part, format);
  // ملفات Excel مضغوطة أصلاً
  return { bytes: Buffer.from(zipSync(files, { level: 0 })), extension: "zip" };
}

/** قائمة أطول من ملف واحد: أجزاء بعناوينها، وورقة مجاميع واحدة للكل. فارغة إذا كفى ملف واحد */
export function splitLong(document: ExportDocument, size: number = EXPORT_LIMITS.fileRows) {
  const long = document.sheets.find(({ rows }) => rows.length > size);
  if (!long) return [];
  const count = Math.ceil(long.rows.length / size);
  const parts = Array.from({ length: count }, (_, i) => {
    const rows = long.rows.slice(i * size, (i + 1) * size);
    const title = `${document.title}، الجزء ${i + 1} من ${count}`;
    return {
      name: `${i + 1}-${long.title}`,
      part: { ...document, title, sheets: [{ ...long, rows, totals: null }] },
    };
  });
  const others = document.sheets.filter((sheet) => sheet !== long);
  const summary = { ...document, sheets: [totalsOf(long), ...others] };
  return [...parts, { name: "المجاميع", part: summary }];
}

const totalsOf = ({ title, columns, rows, totals }: Sheet): Sheet =>
  facts("المجاميع", [
    [`عدد الأسطر في ${title}`, rows.length],
    ...columns.map(({ label }, i) => [`مجموع ${label}`, totals?.[i] ?? null] as const),
  ]);

const renderOne = (document: ExportDocument, format: ExportFormat): Promise<Buffer> =>
  inWorker(new URL("./render.worker.ts", import.meta.url), { document, format });
