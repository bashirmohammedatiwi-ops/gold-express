/** ملف الملصقات، يُحضَّر في خيط مستقل ويُرسل كما هو. طابور واحد في السيرفر لكل من يطبع */
import type { FastifyReply } from "fastify";
import type { Config } from "../../config.ts";
import { inWorker, Turns } from "../../lib/turns.ts";
import type { Label } from "./label-data.ts";

/** غير دور التنزيلات، فلا ينتظر من يغلّف طلباً ملفاً طويلاً يحضره غيره */
const turns = new Turns(40, "طباعة كثيرة الآن. حاول بعد دقيقة");

/** رابط تتبع الزبون، وبعده الرمز العشوائي للشحنة */
export const trackingBase = ({ WEB_ORIGIN }: Pick<Config, "WEB_ORIGIN">) => `${WEB_ORIGIN}/t/`;

export async function sendLabels(reply: FastifyReply, labels: readonly Label[], config: Config) {
  const file = await turns.take(() =>
    inWorker(new URL("./labels.worker.ts", import.meta.url), {
      labels,
      trackingBase: trackingBase(config),
    }),
  );
  return reply
    .type("application/pdf")
    .header("Content-Disposition", 'inline; filename="labels.pdf"')
    .header("Cache-Control", "no-store")
    .send(file);
}
