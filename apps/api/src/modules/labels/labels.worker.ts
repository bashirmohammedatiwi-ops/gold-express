/** يرسم الملصقات في خيط مستقل ثم ينتهي */
import { parentPort, workerData } from "node:worker_threads";
import type { Label } from "./label-data.ts";
import { printLabels } from "./print-labels.ts";

const { labels, trackingBase } = workerData as { labels: Label[]; trackingBase: string };
parentPort?.postMessage(printLabels(labels, trackingBase));
