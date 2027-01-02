/** الدخول والجلسات وأمان الحساب */
import {
  changePasswordBody,
  loginBody,
  meSchema,
  mfaBody,
  mfaSetupBody,
  mfaSetupSchema,
  recoveryCodesSchema,
  STAGES,
  securityEventSchema,
  sessionSchema,
  uuidParam,
  workBody,
  workSchema,
} from "@dahab/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  atStage,
  authOf,
  metaOf,
  ready,
  SESSION_COOKIE,
  signedInFully,
} from "../../http/guards.ts";
import { done, type Module, ok } from "../../http/module.ts";
import { codesByMessage } from "../../lib/messages.ts";
import { AccountService } from "./account.service.ts";
import { DEVICE_DAYS, tokensOf, withToken } from "./devices.ts";
import { LoginService } from "./login.service.ts";
import { SESSION_HOURS } from "./sessions.service.ts";
import { WorkService } from "./work.service.ts";

const DEVICE_COOKIE = "dahab_device";
const signedIn = atStage(...STAGES);

export const authModule: Module = {
  name: "auth",
  register(app, { db, sessions, config }) {
    const login = new LoginService(db, {
      keys: config.SECRETS_KEYS,
      managersApprove: !codesByMessage(config),
    });
    const account = new AccountService(db, config.SECRETS_KEYS);
    const work = new WorkService(db);
    const cookieOptions = {
      path: "/",
      httpOnly: true,
      sameSite: "strict",
      secure: config.NODE_ENV === "production",
    } as const;
    const remember = (request: FastifyRequest, reply: FastifyReply, device: string | null) => {
      if (device === null) return;
      const tokens = withToken(request.cookies[DEVICE_COOKIE], device);
      reply.setCookie(DEVICE_COOKIE, tokens, { ...cookieOptions, maxAge: DEVICE_DAYS * 86_400 });
    };
    const signOut = (reply: FastifyReply) => reply.clearCookie(SESSION_COOKIE, cookieOptions);

    app.post(
      "/api/auth/login",
      {
        config: { rateLimit: { max: 300, timeWindow: "1 minute" } },
        schema: { body: loginBody, response: { 200: ok } },
      },
      async (request, reply) => {
        const { phone, password } = request.body;
        const known = tokensOf(request.cookies[DEVICE_COOKIE]);
        const { token, device } = await login.login(phone, password, known, metaOf(request));
        remember(request, reply, device);
        reply.setCookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_HOURS * 3600 });
        return done;
      },
    );
    app.get(
      "/api/auth/me",
      { onRequest: signedIn, schema: { response: { 200: meSchema } } },
      async (request) => authOf(request).me,
    );
    app.get(
      "/api/auth/work",
      { onRequest: signedInFully, schema: { response: { 200: workSchema } } },
      async (request) => work.list(authOf(request)),
    );
    app.put(
      "/api/auth/work",
      { onRequest: signedInFully, schema: { body: workBody, response: { 200: ok } } },
      async (request) => {
        await work.switchTo(authOf(request), request.body.coverId, metaOf(request));
        return done;
      },
    );
    app.post(
      "/api/auth/mfa",
      { onRequest: signedIn, schema: { body: mfaBody, response: { 200: ok } } },
      async (request, reply) => {
        const device = await login.verifyMfa(
          ...([authOf(request), request.body.code, metaOf(request)] as const),
        );
        remember(request, reply, device);
        return done;
      },
    );
    app.post(
      "/api/auth/password",
      {
        onRequest: atStage("change_password", "setup_mfa", "ready"),
        schema: { body: changePasswordBody, response: { 200: ok } },
      },
      async (request) => {
        const { currentPassword, newPassword } = request.body;
        await account.changePassword(
          authOf(request),
          currentPassword,
          newPassword,
          metaOf(request),
        );
        return done;
      },
    );
    app.post(
      "/api/auth/mfa/setup",
      {
        onRequest: atStage("setup_mfa", "ready"),
        schema: { body: mfaSetupBody, response: { 200: mfaSetupSchema } },
      },
      async (request) =>
        account.startMfaSetup(authOf(request), request.body.password, metaOf(request)),
    );
    app.post(
      "/api/auth/mfa/enable",
      {
        onRequest: atStage("setup_mfa", "ready"),
        schema: { body: mfaBody, response: { 200: recoveryCodesSchema } },
      },
      async (request, reply) => {
        const result = await account.enableMfa(authOf(request), request.body.code, metaOf(request));
        remember(request, reply, result.device);
        return { recoveryCodes: result.recoveryCodes };
      },
    );
    app.post(
      "/api/auth/logout",
      { onRequest: signedIn, schema: { response: { 200: ok } } },
      async (request, reply) => {
        await sessions.logout(authOf(request), metaOf(request));
        signOut(reply);
        return done;
      },
    );
    app.get(
      "/api/auth/sessions",
      { onRequest: ready, schema: { response: { 200: z.array(sessionSchema) } } },
      async (request) => sessions.list(authOf(request)),
    );
    app.get(
      "/api/auth/security",
      { onRequest: ready, schema: { response: { 200: z.array(securityEventSchema) } } },
      async (request) => account.securityEvents(authOf(request)),
    );
    app.delete(
      "/api/auth/sessions/:id",
      // جلساته هو، فيخرج منها ولو كان دوره اطلاعاً فقط
      { onRequest: signedInFully, schema: { params: uuidParam, response: { 200: ok } } },
      async (request) => {
        await sessions.revoke(authOf(request), request.params.id, metaOf(request));
        return done;
      },
    );
  },
};
