/** دخول بوابة شركات التوصيل: عنوانها غير عنوان بوابة التاجر، وكوكيها غير كوكيه */
import {
  type CarrierMe,
  carrierMeSchema,
  codeFromSchema,
  memberCodeBody,
  memberLoginBody,
  memberLoginSchema,
  memberPasswordBody,
} from "@dahab/shared";
import type { FastifyReply } from "fastify";
import type { Config } from "../../config.ts";
import {
  CARRIER_COOKIE,
  CARRIER_DEVICE_COOKIE,
  carrierAuthOf,
  carrierSignedIn,
  carrierUserOf,
} from "../../http/carrier-guard.ts";
import { metaOf } from "../../http/guards.ts";
import { type App, done, ok } from "../../http/module.ts";
import { tellsHere } from "../../lib/carrier-user.ts";
import { DEVICE_DAYS } from "../auth/devices.ts";
import type { CarrierLogin, SignedIn } from "./carrier-login.ts";
import { CARRIER_SESSION_DAYS } from "./carrier-sessions.ts";

const limited = { rateLimit: { max: 300, timeWindow: "1 minute" } };

export function carrierLoginRoutes(app: App, login: CarrierLogin, config: Config): void {
  const options = {
    path: "/",
    httpOnly: true,
    sameSite: "strict",
    secure: config.NODE_ENV === "production",
  } as const;
  const signIn = (reply: FastifyReply, { token, device }: SignedIn): void => {
    const maxAge = CARRIER_SESSION_DAYS * 86_400;
    reply.setCookie(CARRIER_COOKIE, token, { ...options, maxAge });
    if (device) {
      const maxAge = DEVICE_DAYS * 86_400;
      reply.setCookie(CARRIER_DEVICE_COOKIE, device, { ...options, maxAge });
    }
  };

  app.get(
    "/api/carrier-app/auth",
    { config: limited, schema: { response: { 200: codeFromSchema } } },
    async () => ({ from: login.codeFrom }),
  );
  app.post(
    "/api/carrier-app/auth/code",
    { config: limited, schema: { body: memberCodeBody, response: { 200: ok } } },
    async (request) => {
      await login.askForPassword(request.body.phone, metaOf(request));
      return done;
    },
  );
  app.post(
    "/api/carrier-app/auth/password",
    { config: limited, schema: { body: memberPasswordBody, response: { 200: ok } } },
    async (request, reply) => {
      signIn(reply, await login.setPassword(request.body, metaOf(request)));
      return done;
    },
  );
  app.post(
    "/api/carrier-app/auth/login",
    { config: limited, schema: { body: memberLoginBody, response: { 200: memberLoginSchema } } },
    async (request, reply) => {
      const known = request.cookies[CARRIER_DEVICE_COOKIE];
      const result = await login.login(request.body, known, metaOf(request));
      if (!("token" in result)) return result;
      signIn(reply, result);
      return login.answer();
    },
  );
  app.get(
    "/api/carrier-app/me",
    { onRequest: carrierSignedIn, schema: { response: { 200: carrierMeSchema } } },
    async (request): Promise<CarrierMe> => {
      const user = carrierUserOf(request);
      const { id, fullName, phone, job, carrierId, carrierName } = user;
      return { id, fullName, phone, job, carrierId, carrierName, mayTell: tellsHere(user) };
    },
  );
  app.post(
    "/api/carrier-app/auth/logout",
    { onRequest: carrierSignedIn, schema: { response: { 200: ok } } },
    async (request, reply) => {
      await app.carrierSessions.logout(carrierAuthOf(request));
      reply.clearCookie(CARRIER_COOKIE, options);
      return done;
    },
  );
}
