/** يرسم الكشوف في خيط مستقل ثم ينتهي */
import { parentPort, workerData } from "node:worker_threads";
import { type PaperPile, printPapers } from "./print-papers.ts";

parentPort?.postMessage(printPapers(workerData as PaperPile));
