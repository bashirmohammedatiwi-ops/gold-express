/** يقرأ ملف التاجر في خيط مستقل، فملف ثقيل أو تالف لا يوقف السيرفر */
import { parentPort, workerData } from "node:worker_threads";
import { readTableFile, TableRefused } from "./table-file.ts";

/** الخطأ يصل من الخيط بلا نوعه، فسبب الرفض يُرسل جواباً */
export type FileRead = { lines: string[][] } | { refused: string };

const read = await readTableFile(workerData as Uint8Array).then(
  (lines): FileRead => ({ lines }),
  (error): FileRead => {
    if (error instanceof TableRefused) return { refused: error.message };
    throw error;
  },
);
parentPort?.postMessage(Buffer.from(JSON.stringify(read)));
