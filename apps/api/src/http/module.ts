/** ما تعرّفه كل وحدة من النظام، وما يُعطى لها */
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { z } from "zod";
import type { Config } from "../config.ts";
import type { Db } from "../db/client.ts";
import type { SessionsService } from "../modules/auth/sessions.service.ts";

export function createServer(config: Config) {
  const app = Fastify({
    trustProxy: config.TRUST_PROXY || false,
    bodyLimit: 256 * 1024,
    logger:
      config.NODE_ENV === "test"
        ? false
        : { redact: ["req.headers.cookie", "req.headers.authorization"] },
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  return app;
}
export type App = ReturnType<typeof createServer>;

interface ModuleContext {
  db: Db;
  config: Config;
  sessions: SessionsService;
}
/** وحدة واحدة من النظام: تنشئ خدماتها وتعرّف مساراتها */
export type Module = (app: App, context: ModuleContext) => void;

export const ok = z.object({ ok: z.literal(true) });
export const done = { ok: true } as const;
export const created = z.object({ id: z.number().int() });
