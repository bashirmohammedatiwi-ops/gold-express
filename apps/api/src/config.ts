import { z } from "zod";

const secretKey = z
  .string()
  .transform((v) => Buffer.from(v, "base64"))
  .refine((v) => v.length === 32, "must be 32 bytes in base64");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
  DATABASE_URL: z.string().min(1),
  SECRETS_KEY: secretKey,
  /** المفتاح السابق أثناء التبديل فقط: يفتح الأسرار القديمة، ولا يشفر به شيء جديد */
  SECRETS_KEY_OLD: secretKey.optional(),
  WEB_ORIGIN: z.url().transform((v) => new URL(v).origin),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default("127.0.0.1"),
  /** عنوان الوكيل العكسي وحده. فارغ يعني أن ترويسة X-Forwarded-For تُهمل */
  TRUST_PROXY: z.string().default(""),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
