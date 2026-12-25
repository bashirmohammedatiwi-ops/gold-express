/** من صاحب الطلب، وما المسموح له */
import { can, type Permission, type Stage } from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import type { RequestMeta } from "../lib/actor.ts";
import type { Background } from "../lib/background.ts";
import { AppError, forbidden, unauthenticated } from "../lib/errors.ts";
import type { Auth, SessionsService } from "../modules/auth/sessions.service.ts";

declare module "fastify" {
  interface FastifyRequest {
    auth: Auth | null;
  }
  interface FastifyInstance {
    sessions: SessionsService;
    background: Background;
  }
}

export const SESSION_COOKIE = "dahab_session";

export const metaOf = (request: FastifyRequest): RequestMeta => ({
  ip: request.ip,
  userAgent: request.headers["user-agent"]?.slice(0, 300) ?? null,
});
export function authOf(request: FastifyRequest): Auth {
  if (!request.auth) throw unauthenticated();
  return request.auth;
}
export const actorOf = (request: FastifyRequest) => authOf(request).actor;

/** يفتح الطلب لمن وصل إلى إحدى هذه المراحل من الدخول */
export const atStage =
  (...stages: Stage[]) =>
  async (request: FastifyRequest) => {
    const token = request.cookies[SESSION_COOKIE];
    request.auth = token ? await request.server.sessions.resolve(token) : null;
    if (!stages.includes(authOf(request).stage)) {
      throw new AppError(403, "stage", "أكمل خطوات الدخول أولاً");
    }
  };
export const ready = atStage("ready");

/** يفتح الطلب لمن أكمل الدخول وله واحدة من هذه الصلاحيات */
export const allow = (...permissions: Permission[]) => [
  ready,
  async (request: FastifyRequest) => {
    const actor = actorOf(request);
    if (!permissions.some((permission) => can(actor, permission))) throw forbidden();
  },
];
