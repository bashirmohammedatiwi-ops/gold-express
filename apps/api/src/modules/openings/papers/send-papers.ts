/** ملف الكشوف، يُحضَّر في خيط مستقل ويُرسل كما هو */
import type { FastifyReply } from "fastify";
import { sendFile } from "../../../exports/exporter.ts";
import { inWorker, Turns } from "../../../lib/turns.ts";
import type { OpeningPaper, PaperPile } from "./print-papers.ts";

/** ملف فرع كبير يأخذ ثوانٍ، فلا ينتظره من يطبع ملصقاً */
const turns = new Turns(10, "طباعة كثيرة الآن. حاول بعد دقيقة");

export async function sendPapers(
  reply: FastifyReply,
  papers: readonly OpeningPaper[],
  fileName: string,
) {
  const pile: PaperPile = { papers, printedAt: new Date().toISOString() };
  const bytes = await turns.take(() =>
    inWorker(new URL("./papers.worker.ts", import.meta.url), pile),
  );
  return sendFile(reply, { bytes, fileName: `${fileName}.pdf` });
}
