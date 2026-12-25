import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  SECRETS_KEY: z
    .string()
    .transform((v) => Buffer.from(v, "base64"))
    .refine((v) => v.length === 32, "SECRETS_KEY must be 32 bytes in base64"),
  WEB_ORIGIN: z.url().transform((v) => new URL(v).origin),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default("127.0.0.1"),
  TRUST_PROXY: z.string().default("loopback"),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  }
  return parsed.data;
}
