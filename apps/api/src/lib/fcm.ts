/**
 * Firebase Cloud Messaging للهاتفين معاً: https://firebase.google.com/docs/cloud-messaging/send/v1-api
 * بلا مكتبتهم: طلبان، واحد لرمز الدخول من ملف الحساب، وواحد للرسالة.
 */
import { createSign } from "node:crypto";
import { z } from "zod";
import type { Push, PushMessage } from "./push.ts";

const WAIT_MS = 10_000;
/** ساعة عمر الرمز عندهم. نجدده قبلها */
const TOKEN_MS = 55 * 60_000;
/** ما لم يصل هاتفاً مغلقاً في يوم لم يعد خبراً */
const KEEP_SECONDS = 86_400;

const account = z.object({
  project_id: z.string().min(1),
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.url(),
});
export type PushAccount = z.infer<typeof account>;
/** ملف الحساب كما ينزل من Firebase، مكتوباً base64 في سطر واحد */
export const pushAccount = z
  .base64()
  .transform((text) => JSON.parse(Buffer.from(text, "base64").toString("utf8")) as unknown)
  .pipe(account);

export function fcm(key: PushAccount, server = "https://fcm.googleapis.com"): Push {
  let access: { token: string; endsAt: number } | null = null;
  const signedIn = async (): Promise<string> => {
    if (!access || access.endsAt < Date.now()) {
      access = { token: await signIn(key), endsAt: Date.now() + TOKEN_MS };
    }
    return access.token;
  };
  return {
    async send(message) {
      const answer = await fetch(`${server}/v1/projects/${key.project_id}/messages:send`, {
        method: "POST",
        signal: AbortSignal.timeout(WAIT_MS),
        headers: {
          authorization: `Bearer ${await signedIn()}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ message: written(message) }),
      });
      if (answer.ok) return "sent";
      // 404 وحده يعني أن التطبيق أُزيل. و400 و403 خطأ في رسالتنا أو حسابنا، فلا يُنسى هاتف بسببهما
      if (answer.status === 404) return "gone";
      if (answer.status === 400 || answer.status === 403) return "refused";
      if (answer.status === 401) access = null;
      throw new Error(`FCM answered ${answer.status}`);
    },
  };
}

const written = ({ token, title, text, data }: PushMessage) => ({
  ...{ token, data, notification: { title, body: text } },
  android: { priority: "high", ttl: `${KEEP_SECONDS}s` },
  apns: {
    headers: {
      "apns-expiration": String(Math.floor(Date.now() / 1000) + KEEP_SECONDS),
    },
    payload: { aps: { sound: "default" } },
  },
});

/** طلب موقّع بمفتاح الحساب نجيء به برمز يعمل ساعة */
async function signIn({ client_email, private_key, token_uri }: PushAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    ...{ iss: client_email, aud: token_uri, iat: now, exp: now + 3600 },
    scope: "https://www.googleapis.com/auth/firebase.messaging",
  };
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}`;
  const signature = createSign("RSA-SHA256").update(unsigned).sign(private_key, "base64url");
  const answer = await fetch(token_uri, {
    method: "POST",
    signal: AbortSignal.timeout(WAIT_MS),
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: `${unsigned}.${signature}`,
    }),
  });
  if (!answer.ok) throw new Error(`FCM sign-in answered ${answer.status}`);
  return z.object({ access_token: z.string() }).parse(await answer.json()).access_token;
}
