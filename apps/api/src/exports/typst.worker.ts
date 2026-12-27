/** يرسم قالباً واحداً في خيط مستقل ثم ينتهي */
import { parentPort, workerData } from "node:worker_threads";
import { compileTypst } from "./typst.ts";

const { template, data } = workerData as { template: string; data: unknown };
parentPort?.postMessage(compileTypst(new URL(template), data));
