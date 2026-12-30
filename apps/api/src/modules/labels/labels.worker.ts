/** يرسم الملصقات في خيط مستقل ثم ينتهي */
import { parentPort, workerData } from "node:worker_threads";
import { type BlankSheet, type LabelSheet, printBlankLabels, printLabels } from "./print-labels.ts";

const sheet = workerData as LabelSheet | BlankSheet;
parentPort?.postMessage("numbers" in sheet ? printBlankLabels(sheet) : printLabels(sheet));
