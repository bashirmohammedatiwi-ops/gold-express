/** يرسم الملصقات في خيط مستقل ثم ينتهي */
import { parentPort, workerData } from "node:worker_threads";
import { type LabelSheet, printLabels } from "./print-labels.ts";

parentPort?.postMessage(printLabels(workerData as LabelSheet));
