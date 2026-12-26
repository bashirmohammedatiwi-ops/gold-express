/** حال الخدمة للجميع بلا مفتاح. يقرؤها المبرمج عندما لا يعمل نظامه، ويقرؤها نظامه إن أراد */
import { apiStatusSchema } from "@dahab/shared";
import { z } from "zod";
import type { Db } from "../../../db/client.ts";
import type { App } from "../../../http/module.ts";
import { readStatus } from "./link-history.ts";

/** عطل يعني أن كثيرين يفتحونها معاً، وتُقرأ لهم كلهم مرة واحدة */
const FRESH_MS = 15_000;
const query = z.object({ lang: z.enum(["ar", "en"]).default("en") });

export function statusRoutes(v1: App, db: Db): void {
  const read = new Map<string, { at: number; status: ReturnType<typeof readStatus> }>();
  v1.get(
    "/status",
    { schema: { security: [], querystring: query, response: { 200: apiStatusSchema } } },
    async (request, reply) => {
      const { lang } = request.query;
      const known = read.get(lang);
      const isFresh = known !== undefined && Date.now() - known.at < FRESH_MS;
      const status = isFresh ? known.status : readStatus(db, lang);
      if (!isFresh) {
        read.set(lang, { at: Date.now(), status });
        // ما فشل لا يُحفظ
        status.catch(() => read.delete(lang));
      }
      return reply.header("cache-control", "public, max-age=15").send(await status);
    },
  );
}
