/** يقرأ ملف التاجر في خيط مستقل، فملف ثقيل أو تالف لا يوقف السيرفر */
import { parentPort, workerData } from "node:worker_threads";
import { readTableFile } from "./table-file.ts";

const lines = await readTableFile(workerData as Uint8Array);
parentPort?.postMessage(Buffer.from(JSON.stringify(lines)));
