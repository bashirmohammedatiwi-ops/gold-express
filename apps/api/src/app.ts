import { apiErrorSchema, errorSchema } from "@dahab/shared";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import { jsonSchemaTransform } from "fastify-type-provider-zod";
import { z } from "zod";
import { cleanUp } from "./cleanup.ts";
import type { Config } from "./config.ts";
import { Db } from "./db/client.ts";
import { CarrierExporter } from "./exports/carrier-exporter.ts";
import { expireFiles } from "./exports/expiry.ts";
import { Exporter } from "./exports/exporter.ts";
import { MemberExporter } from "./exports/member-exporter.ts";
import { Preparer } from "./exports/preparer.ts";
import { Renderer } from "./exports/renderer.ts";
import { appBuilds, refuseOldApp } from "./http/app-build.ts";
import { handleError } from "./http/error-handler.ts";
import { type App, createServer, type Module, registerModules } from "./http/module.ts";
import { Background } from "./lib/background.ts";
import { forbidden } from "./lib/errors.ts";
import { createStores, tryStore } from "./lib/file-store.ts";
import { allOf } from "./lib/in-turn.ts";
import { Signs } from "./lib/signs.ts";
import { SessionsService } from "./modules/auth/sessions.service.ts";
import { CarrierSessions } from "./modules/carrier-portal/carrier-sessions.ts";
import { MODULES } from "./modules/index.ts";
import { MemberSessions } from "./modules/merchant-team/member-sessions.ts";

const CLEAN_UP_EVERY = 3_600_000;
const TRY_STORE_EVERY = 300_000;

const health = z.object({
  ok: z.literal(true),
  /** تعرف منه الشاشات أي نسخة خلفها */
  isTraining: z.boolean(),
  apps: z.object({
    oldest: z.number().int(),
    newest: z.number().int(),
    url: z.string().nullable(),
  }),
});

/** كل كوكي يعمل من موقعه وحده. المندوب يدخل بحساب الموظفين، ودوره يحدد ما يفتحه */
function originsOf(url: string, config: Config): (string | undefined)[] {
  if (url.startsWith("/api/merchant-app/")) return [config.MERCHANT_ORIGIN, config.PORTAL_ORIGIN];
  if (url.startsWith("/api/carrier-app/")) return [config.CARRIERS_ORIGIN];
  return [config.WEB_ORIGIN, config.COURIER_ORIGIN];
}

async function registerPlugins(app: App) {
  await app.register(helmet);
  await app.register(cookie);
  // حد المسار يُضاف إلى حرّاسه. ومسارات كثيرة تشترك بقائمة حرّاس واحدة، فتُنسخ حتى لا يصل حد
  // أحدها إلى غيره
  app.addHook("onRoute", (route) => {
    if (Array.isArray(route.onRequest)) route.onRequest = [...route.onRequest];
  });
  // سد أول ضد الإغراق لكل عنوان. الحد الفعلي لكل مستخدم ولكل رقم، وهو في القاعدة تشترك به السيرفرات
  await app.register(rateLimit, { max: 6000, timeWindow: "1 minute" });
  await app.register(swagger, {
    openapi: { info: { title: "Dahab Express API", version: "0.1.0" } },
    transform: jsonSchemaTransform,
  });
  // شكل الخطأ واحد في كل المسارات، فيدخل التوثيق دون تكراره في كل وحدة
  app.addHook("onRoute", (route) => {
    const { schema } = route;
    if (!schema || schema.hide) return;
    const shape = route.url.startsWith("/v1/") ? apiErrorSchema : errorSchema;
    schema.response = { ...(schema.response ?? {}), "4xx": shape, "5xx": shape };
  });
}

export async function buildApp(config: Config, modules: readonly Module[] = MODULES) {
  const db = new Db(config.DATABASE_URL, config.DB_POOL_SIZE);
  await db.assertLimitedAccount();
  await db.assertTraining(config.TRAINING);
  const sessions = new SessionsService(db);
  const app = createServer(config);
  app.decorate("sessions", sessions);
  app.decorate("memberSessions", new MemberSessions(db, config.SECRETS_KEYS[0]));
  app.decorate("carrierSessions", new CarrierSessions(db));
  app.decorateRequest("auth", null);
  app.decorateRequest("memberAuth", null);
  app.decorateRequest("carrierAuth", null);

  const { photos, files } = createStores(config);
  const renderer = new Renderer(config.TRAINING);
  const exporter = new Exporter(db, renderer);
  const preparer = new Preparer(db, exporter, renderer, files);
  const background = new Background(new Signs(db));
  app.decorate("background", background);
  background.add({
    name: "clean_up",
    everyMs: CLEAN_UP_EVERY,
    run: () =>
      allOf(
        () => cleanUp(db),
        () => expireFiles(db, files),
      ),
  });
  // فشله يظهر في المراقبة باسم tasks_failing، وفي السجل باسمه
  background.add({ name: "file_store", everyMs: TRY_STORE_EVERY, run: () => tryStore(files) });
  app.addHook("onClose", async () => {
    await background.stop();
    await preparer.stop();
    await db.close();
  });

  await registerPlugins(app);
  app.setErrorHandler(handleError);
  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ code: "not_found", message: "العنوان غير موجود" }),
  );

  app.addHook("onRequest", refuseOldApp(config));
  // الكوكي وحده لا يكفي للتعديل: نرفض أي طلب قادم من موقع آخر. وتطبيق الهاتف لا يرسل origin
  app.addHook("onRequest", async (request) => {
    if (request.method === "GET" || request.method === "HEAD") return;
    const { origin } = request.headers;
    if (origin === undefined) return;
    if (!originsOf(request.url, config).includes(origin)) throw forbidden("مصدر الطلب مرفوض");
  });

  // يُسأل كل ثانيتين، فلا يملأ السجل. الخطأ وحده يُكتب
  const quiet = { logLevel: "warn", schema: { response: { 200: health } } } as const;
  app.get("/api/health", quiet, async () => {
    // سيرفر لا يصل القاعدة لا يخدم أحداً، فيخرج من الدور
    await db.ping();
    const isTraining = config.TRAINING;
    return {
      ok: true as const,
      isTraining,
      apps: appBuilds(config),
    };
  });

  const memberExporter = new MemberExporter(db, renderer);
  const carrierExporter = new CarrierExporter(db, renderer);
  const services = {
    db,
    config,
    sessions,
    exporter,
    memberExporter,
    carrierExporter,
    renderer,
    files,
    photos,
    background,
  };
  await registerModules(app, modules, services);
  if (config.BACKGROUND) {
    preparer.start((error) => app.log.error(error, "preparing files failed"));
    background.start((error, name) => app.log.error(error, `background task ${name} failed`));
  }

  if (config.NODE_ENV !== "production") {
    app.get("/api/openapi.json", { schema: { hide: true } }, async () => app.swagger());
  }
  return app;
}
