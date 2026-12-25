import type { Permission, Stage } from "@dahab/shared";
import * as c from "@dahab/shared";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import {
  hasZodFastifySchemaValidationErrors,
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { z } from "zod";
import type { Config } from "./config.ts";
import { Db } from "./db/client.ts";
import type { RequestMeta } from "./lib/actor.ts";
import { AppError, forbidden, fromUniqueViolation, unauthenticated } from "./lib/errors.ts";
import { AuditService } from "./modules/audit.service.ts";
import { type Auth, AuthService, SESSION_HOURS } from "./modules/auth.service.ts";
import { OrgService } from "./modules/org.service.ts";
import { UsersService } from "./modules/users.service.ts";

declare module "fastify" {
  interface FastifyRequest {
    auth: Auth | null;
  }
}

const COOKIE = "dahab_session";
const ok = z.object({ ok: z.literal(true) });
const done = { ok: true } as const;

const metaOf = (request: FastifyRequest): RequestMeta => ({
  ip: request.ip,
  userAgent: request.headers["user-agent"]?.slice(0, 300) ?? null,
});

function authOf(request: FastifyRequest): Auth {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}
const actorOf = (request: FastifyRequest) => authOf(request).actor;

export async function buildApp(config: Config) {
  const db = new Db(config.DATABASE_URL);
  const auth = new AuthService(db, config.SECRETS_KEY);
  const org = new OrgService(db);
  const people = new UsersService(db);
  const audit = new AuditService(db);

  const app = Fastify({
    trustProxy: config.TRUST_PROXY,
    bodyLimit: 256 * 1024,
    logger:
      config.NODE_ENV === "test"
        ? false
        : { redact: ["req.headers.cookie", "req.headers.authorization"] },
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.addHook("onClose", () => db.close());

  await app.register(helmet);
  await app.register(cookie);
  // موظفو الفرع كلهم يخرجون من عنوان إنترنت واحد، لذلك الحد العام واسع
  await app.register(rateLimit, { max: 1200, timeWindow: "1 minute" });
  await app.register(swagger, {
    openapi: { info: { title: "Dahab Express API", version: "0.1.0" } },
    transform: jsonSchemaTransform,
  });

  app.setErrorHandler((error, request, reply) => {
    const known = error instanceof AppError ? error : fromUniqueViolation(error);
    if (known) {
      return reply
        .status(known.status)
        .send({ code: known.code, message: known.message, fields: known.fields });
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      const fields: Record<string, string> = {};
      for (const issue of error.validation) {
        const path = issue.instancePath.split("/").filter(Boolean).join(".");
        fields[path] ??= issue.message ?? "قيمة غير صحيحة";
      }
      return reply.status(422).send({ code: "invalid", message: "راجع الحقول المؤشرة", fields });
    }
    const status = (error as { statusCode?: number }).statusCode ?? 500;
    if (status === 429) {
      return reply.status(429).send({ code: "rate_limited", message: "طلبات كثيرة، انتظر قليلاً" });
    }
    if (status < 500) {
      return reply.status(status).send({ code: "bad_request", message: "الطلب غير صحيح" });
    }
    request.log.error(error);
    return reply
      .status(500)
      .send({ code: "internal", message: "حدث خطأ في النظام. حاول مرة ثانية" });
  });
  app.setNotFoundHandler((_request, reply) =>
    reply.status(404).send({ code: "not_found", message: "العنوان غير موجود" }),
  );

  // الكوكي وحده لا يكفي للتعديل: نرفض أي طلب قادم من موقع آخر
  app.addHook("onRequest", async (request) => {
    if (request.method === "GET" || request.method === "HEAD") return;
    const { origin } = request.headers;
    if (origin !== undefined && origin !== config.WEB_ORIGIN) throw forbidden("مصدر الطلب مرفوض");
  });

  app.decorateRequest("auth", null);

  /** يفتح الطلب لمن وصل إلى إحدى هذه المراحل */
  const atStage =
    (...stages: Stage[]) =>
    async (request: FastifyRequest) => {
      const token = request.cookies[COOKIE];
      request.auth = token ? await auth.resolve(token) : null;
      const current = authOf(request);
      if (!stages.includes(current.stage)) {
        throw new AppError(403, "stage", "أكمل خطوات الدخول أولاً");
      }
    };
  const signedIn = atStage("mfa", "change_password", "setup_mfa", "ready");
  const ready = atStage("ready");
  const allow = (permission: Permission) => [
    ready,
    async (request: FastifyRequest) => {
      if (!c.can(actorOf(request).role, permission)) throw forbidden();
    },
  ];

  const cookieOptions = {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure: config.NODE_ENV === "production",
  } as const;
  const signOut = (reply: FastifyReply) => reply.clearCookie(COOKIE, cookieOptions);

  app.get("/api/health", { schema: { response: { 200: ok } } }, async () => {
    await db.ping();
    return done;
  });

  // ─── الدخول ───
  app.post(
    "/api/auth/login",
    {
      config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
      schema: { body: c.loginBody, response: { 200: ok } },
    },
    async (request, reply) => {
      const { phone, password } = request.body;
      const token = await auth.login(phone, password, metaOf(request));
      reply.setCookie(COOKIE, token, { ...cookieOptions, maxAge: SESSION_HOURS * 3600 });
      return done;
    },
  );
  app.get(
    "/api/auth/me",
    { onRequest: signedIn, schema: { response: { 200: c.meSchema } } },
    async (request) => authOf(request).me,
  );
  app.post(
    "/api/auth/mfa",
    { onRequest: signedIn, schema: { body: c.mfaBody, response: { 200: ok } } },
    async (request) => {
      await auth.verifyMfa(authOf(request), request.body.code, metaOf(request));
      return done;
    },
  );
  app.post(
    "/api/auth/password",
    {
      onRequest: atStage("change_password", "setup_mfa", "ready"),
      schema: { body: c.changePasswordBody, response: { 200: ok } },
    },
    async (request) => {
      const { currentPassword, newPassword } = request.body;
      await auth.changePassword(authOf(request), currentPassword, newPassword, metaOf(request));
      return done;
    },
  );
  app.post(
    "/api/auth/mfa/setup",
    { onRequest: atStage("setup_mfa", "ready"), schema: { response: { 200: c.mfaSetupSchema } } },
    async (request) => auth.startMfaSetup(authOf(request)),
  );
  app.post(
    "/api/auth/mfa/enable",
    {
      onRequest: atStage("setup_mfa", "ready"),
      schema: { body: c.mfaBody, response: { 200: c.recoveryCodesSchema } },
    },
    async (request) => ({
      recoveryCodes: await auth.enableMfa(authOf(request), request.body.code, metaOf(request)),
    }),
  );
  app.post(
    "/api/auth/logout",
    { onRequest: signedIn, schema: { response: { 200: ok } } },
    async (request, reply) => {
      await auth.logout(authOf(request), metaOf(request));
      signOut(reply);
      return done;
    },
  );
  app.get(
    "/api/auth/sessions",
    { onRequest: ready, schema: { response: { 200: z.array(c.sessionSchema) } } },
    async (request) => auth.listSessions(authOf(request)),
  );
  app.delete(
    "/api/auth/sessions/:id",
    { onRequest: ready, schema: { params: c.uuidParam, response: { 200: ok } } },
    async (request) => {
      await auth.revokeSession(authOf(request), request.params.id, metaOf(request));
      return done;
    },
  );

  // ─── الشركة ───
  const created = z.object({ id: z.number().int() });
  app.get(
    "/api/overview",
    { onRequest: allow("dashboard.use"), schema: { response: { 200: c.overviewSchema } } },
    async (request) => org.overview(actorOf(request)),
  );
  app.get(
    "/api/regions",
    { onRequest: allow("branches.read"), schema: { response: { 200: z.array(c.regionSchema) } } },
    async (request) => org.listRegions(actorOf(request)),
  );
  app.post(
    "/api/regions",
    {
      onRequest: allow("branches.write"),
      schema: { body: c.regionCreateBody, response: { 201: created } },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await org.createRegion(actorOf(request), request.body.name, metaOf(request))),
  );
  app.patch(
    "/api/regions/:id",
    {
      onRequest: allow("branches.write"),
      schema: { params: c.idParam, body: c.regionUpdateBody, response: { 200: ok } },
    },
    async (request) => {
      await org.updateRegion(actorOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );
  app.get(
    "/api/branches",
    { onRequest: allow("branches.read"), schema: { response: { 200: z.array(c.branchSchema) } } },
    async (request) => org.listBranches(actorOf(request)),
  );
  app.post(
    "/api/branches",
    {
      onRequest: allow("branches.write"),
      schema: { body: c.branchCreateBody, response: { 201: created } },
    },
    async (request, reply) =>
      reply
        .status(201)
        .send(await org.createBranch(actorOf(request), request.body, metaOf(request))),
  );
  app.patch(
    "/api/branches/:id",
    {
      onRequest: allow("branches.write"),
      schema: { params: c.idParam, body: c.branchUpdateBody, response: { 200: ok } },
    },
    async (request) => {
      await org.updateBranch(actorOf(request), request.params.id, request.body, metaOf(request));
      return done;
    },
  );

  // ─── المستخدمون ───
  app.get(
    "/api/users",
    {
      onRequest: allow("users.read"),
      schema: { querystring: c.userListQuery, response: { 200: c.userListSchema } },
    },
    async (request) => people.list(actorOf(request), request.query),
  );
  app.post(
    "/api/users",
    {
      onRequest: allow("users.write"),
      schema: { body: c.userCreateBody, response: { 201: c.userWithPasswordSchema } },
    },
    async (request, reply) =>
      reply.status(201).send(await people.create(actorOf(request), request.body, metaOf(request))),
  );
  app.patch(
    "/api/users/:id",
    {
      onRequest: allow("users.write"),
      schema: { params: c.uuidParam, body: c.userUpdateBody, response: { 200: c.userSchema } },
    },
    async (request) =>
      people.update(actorOf(request), request.params.id, request.body, metaOf(request)),
  );
  app.post(
    "/api/users/:id/reset-password",
    {
      onRequest: allow("users.write"),
      schema: { params: c.uuidParam, response: { 200: c.userWithPasswordSchema } },
    },
    async (request) => people.resetPassword(actorOf(request), request.params.id, metaOf(request)),
  );
  app.post(
    "/api/users/:id/reset-mfa",
    {
      onRequest: allow("users.write"),
      schema: { params: c.uuidParam, response: { 200: c.userSchema } },
    },
    async (request) => people.resetMfa(actorOf(request), request.params.id, metaOf(request)),
  );

  // ─── السجل ───
  app.get(
    "/api/audit",
    {
      onRequest: allow("audit.read"),
      schema: { querystring: c.auditListQuery, response: { 200: c.auditListSchema } },
    },
    async (request) => audit.list(actorOf(request), request.query),
  );

  if (config.NODE_ENV !== "production") {
    app.get("/api/openapi.json", { schema: { hide: true } }, async () => app.swagger());
  }
  return app;
}
