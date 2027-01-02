/** دخول تطبيق التاجر واختيار مكان العمل */
import {
  changePasswordBody,
  codeFromSchema,
  deviceDecisionBody,
  memberChoiceBody,
  memberCodeBody,
  memberLoginBody,
  memberLoginSchema,
  memberMeSchema,
  memberPasswordBody,
  newDeviceSchema,
  uuidParam,
} from "@dahab/shared";
import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Config } from "../../config.ts";
import { metaOf } from "../../http/guards.ts";
import {
  DEVICE_COOKIE,
  MEMBER_COOKIE,
  memberAuthOf,
  memberSignedIn,
} from "../../http/member-guard.ts";
import { type App, done, ok } from "../../http/module.ts";
import { DEVICE_DAYS, tokensOf, withToken } from "../auth/devices.ts";
import type { MemberLogin } from "./member-login.ts";
import { MEMBER_SESSION_DAYS } from "./member-sessions.ts";
import type { NewDevices } from "./new-devices.ts";

/**
 * من يجرّب النظام يدخل بتجار كثيرين من هاتف واحد. الطلب المنتظر يأخذ مكاناً أيضاً، فإذا ضاق العدد
 * أخرج واحدٌ الآخرَ حتى ينتظروا كلهم
 */
const MERCHANTS_ON_ONE_PHONE = 20;
const limited = { rateLimit: { max: 300, timeWindow: "1 minute" } };

export function memberLoginRoutes(
  app: App,
  { login, devices }: { login: MemberLogin; devices: NewDevices },
  config: Config,
): void {
  const { memberSessions } = app;
  const options = {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure: config.NODE_ENV === "production",
  } as const;
  // هاتف يدخل منه تاجران بالدور يبقى معروفاً لكل منهما
  const keepDevice = (
    { cookies }: FastifyRequest,
    reply: FastifyReply,
    device: string | null | undefined,
  ) => {
    if (!device) return;
    const tokens = withToken(cookies[DEVICE_COOKIE], device, MERCHANTS_ON_ONE_PHONE);
    reply.setCookie(DEVICE_COOKIE, tokens, { ...options, maxAge: DEVICE_DAYS * 86_400 });
  };
  const signIn = (
    request: FastifyRequest,
    reply: FastifyReply,
    { token, device }: { token: string; device: string | null },
  ) => {
    reply.setCookie(MEMBER_COOKIE, token, { ...options, maxAge: MEMBER_SESSION_DAYS * 86_400 });
    keepDevice(request, reply, device);
  };

  app.get(
    "/api/merchant-app/auth",
    { config: limited, schema: { response: { 200: codeFromSchema } } },
    async () => ({ from: login.codeFrom }),
  );
  app.post(
    "/api/merchant-app/auth/code",
    { config: limited, schema: { body: memberCodeBody, response: { 200: ok } } },
    async (request) => {
      await login.askForPassword(request.body.phone, metaOf(request));
      return done;
    },
  );
  app.post(
    "/api/merchant-app/auth/password",
    { config: limited, schema: { body: memberPasswordBody, response: { 200: ok } } },
    async (request, reply) => {
      signIn(request, reply, await login.setPassword(request.body, metaOf(request)));
      return done;
    },
  );
  app.post(
    "/api/merchant-app/auth/login",
    { config: limited, schema: { body: memberLoginBody, response: { 200: memberLoginSchema } } },
    async (request, reply) => {
      const known = tokensOf(request.cookies[DEVICE_COOKIE], MERCHANTS_ON_ONE_PHONE);
      const signedIn = await login.login(request.body, known, metaOf(request));
      if (signedIn.token === null) {
        keepDevice(request, reply, signedIn.device);
        return signedIn.answer;
      }
      signIn(request, reply, signedIn);
      return login.done;
    },
  );
  app.get(
    "/api/merchant-app/me",
    { onRequest: memberSignedIn, schema: { response: { 200: memberMeSchema } } },
    async (request) => memberSessions.me(memberAuthOf(request)),
  );
  app.get(
    "/api/merchant-app/new-devices",
    { onRequest: memberSignedIn, schema: { response: { 200: z.array(newDeviceSchema) } } },
    async (request) => devices.waiting(memberAuthOf(request).personId),
  );
  app.post(
    "/api/merchant-app/new-devices/:id/decision",
    {
      onRequest: memberSignedIn,
      schema: { params: uuidParam, body: deviceDecisionBody, response: { 200: ok } },
    },
    async (request) => {
      const { params, body } = request;
      await devices.decide(
        memberAuthOf(request).personId,
        params.id,
        body.approve,
        metaOf(request),
      );
      return done;
    },
  );
  app.post(
    "/api/merchant-app/own-password",
    { onRequest: memberSignedIn, schema: { body: changePasswordBody, response: { 200: ok } } },
    async (request, reply) => {
      signIn(
        request,
        reply,
        await login.changePassword(memberAuthOf(request), request.body, metaOf(request)),
      );
      return done;
    },
  );
  app.post(
    "/api/merchant-app/place",
    { onRequest: memberSignedIn, schema: { body: memberChoiceBody, response: { 200: ok } } },
    async (request) => {
      await memberSessions.choose(memberAuthOf(request), request.body.memberId);
      return done;
    },
  );
  app.post(
    "/api/merchant-app/invites/accept",
    { onRequest: memberSignedIn, schema: { body: memberChoiceBody, response: { 200: ok } } },
    async (request) => {
      await login.accept(memberAuthOf(request), request.body.memberId, metaOf(request));
      return done;
    },
  );
  app.post(
    "/api/merchant-app/auth/logout",
    { onRequest: memberSignedIn, schema: { response: { 200: ok } } },
    async (request, reply) => {
      await memberSessions.logout(memberAuthOf(request));
      reply.clearCookie(MEMBER_COOKIE, options);
      return done;
    },
  );
}
