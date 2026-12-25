/** يرسم الملفات واحداً بعد واحد في خيط مستقل، فلا تأخذ التنزيلات معالجات السيرفر من العمل اليومي */
import { Worker } from "node:worker_threads";
import { EXPORT_LIMITS } from "@dahab/shared";
import { zipSync } from "fflate";
import { AppError } from "../lib/errors.ts";
import type { ExportFormat } from "./definition.ts";
import { type ExportDocument, facts, type Sheet } from "./document.ts";

/** ملفات تنتظر دورها في السيرفر الواحد. بعدها نطلب من المستخدم أن يعيد المحاولة */
const MAX_WAITING = 20;

export interface RenderedFile {
  bytes: Buffer;
  extension: ExportFormat | "zip";
}

export class Renderer {
  #waiting = 0;
  #last: Promise<unknown> = Promise.resolve();

  async render(document: ExportDocument, format: ExportFormat): Promise<RenderedFile> {
    if (this.#waiting >= MAX_WAITING) {
      throw new AppError(503, "exports_busy", "تنزيلات كثيرة الآن. حاول بعد دقيقة");
    }
    this.#waiting += 1;
    const turn = this.#last.then(() => renderAll(document, format));
    this.#last = turn.catch(() => undefined);
    try {
      return await turn;
    } finally {
      this.#waiting -= 1;
    }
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

function renderOne(document: ExportDocument, format: ExportFormat): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./render.worker.ts", import.meta.url), {
      workerData: { document, format },
    });
    worker.once("message", (file: Uint8Array) => resolve(Buffer.from(file)));
    worker.once("error", reject);
    worker.once("exit", (code) => reject(new Error(`export worker stopped with code ${code}`)));
  });
}
