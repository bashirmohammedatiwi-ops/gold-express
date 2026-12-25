/** يرسم ملفاً واحداً في خيط مستقل ثم ينتهي، فلا يوقف الرسم مسح الشحنات وتعود ذاكرته كلها */
import { parentPort, workerData } from "node:worker_threads";
import type { ExportFormat } from "./definition.ts";
import type { ExportDocument } from "./document.ts";

const { document, format } = workerData as { document: ExportDocument; format: ExportFormat };
// لا نحمّل إلا مكتبة الشكل المطلوب
const file =
  format === "pdf"
    ? (await import("./pdf.ts")).toPdf(document)
    : await (await import("./xlsx.ts")).toXlsx(document);
parentPort?.postMessage(file);
