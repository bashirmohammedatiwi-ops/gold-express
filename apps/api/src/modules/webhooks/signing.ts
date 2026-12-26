/** توقيع الإشعارات بمعيار Standard Webhooks، وله مكتبات جاهزة في كل لغة: standardwebhooks.com */
import { createHmac, randomBytes } from "node:crypto";

const PREFIX = "whsec_";
export const newSigningSecret = (): string => PREFIX + randomBytes(32).toString("base64");

export interface Signed {
  id: string;
  at: Date;
  body: string;
}
/** أكثر من سر أثناء التبديل: يكفي من يستقبل أن يطابق واحداً */
export function signedHeaders({ id, at, body }: Signed, secrets: readonly string[]) {
  const timestamp = String(Math.floor(at.getTime() / 1000));
  const sign = (secret: string) =>
    createHmac("sha256", Buffer.from(secret.slice(PREFIX.length), "base64"))
      .update(`${id}.${timestamp}.${body}`)
      .digest("base64");
  return {
    "Content-Type": "application/json",
    "User-Agent": "DahabExpress-Webhooks/1",
    "webhook-id": id,
    "webhook-timestamp": timestamp,
    "webhook-signature": secrets.map((secret) => `v1,${sign(secret)}`).join(" "),
  };
}
