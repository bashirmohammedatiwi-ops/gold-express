/** من صاحب الطلب، وما المسموح له */
import { can, HOME_WORK, onlyReads, type Permission, type Stage, WORK_HEADER } from "@dahab/shared";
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
/** أكمل الدخول. لما يبدّل به عمله، فلا يمنعه منه أن تغطيته انتهت */
export const signedInFully = atStage("ready");

/** ما كُتب لفرع لا يُنفذ في غيره: بدّل عمله من نافذة ثانية، أو انتهت تغطيته وهو يكتب */
function assertSameWork(request: FastifyRequest): void {
  const { actor, chosenCoverId } = authOf(request);
  const wanted = request.headers[WORK_HEADER] ?? chosenCoverId ?? HOME_WORK;
  if (String(wanted) !== String(actor.coverId ?? HOME_WORK)) {
    throw new AppError(
      409,
      "work_changed",
      "تبدّل الفرع الذي تعمل فيه بعد أن فتحت هذه الشاشة. لم يُحفظ شيء",
    );
  }
}
const READS = ["GET", "HEAD"];
/** هنا لكل المسارات معاً، فمسار جديد يكتب بصلاحية قراءة لا يُفتح لمن دوره اطلاع فقط */
function assertMayWrite({ method, auth }: FastifyRequest): void {
  if (!READS.includes(method) && auth && onlyReads(auth.actor)) {
    throw forbidden("دورك للاطلاع فقط، ولا يغيّر شيئاً");
  }
}
export const ready = async (request: FastifyRequest) => {
  await signedInFully(request);
  assertSameWork(request);
  assertMayWrite(request);
};

/** يفتح الطلب لمن أكمل الدخول وله واحدة من هذه الصلاحيات */
export const allow = (...permissions: Permission[]) => [
  ready,
  async (request: FastifyRequest) => {
    const actor = actorOf(request);
    if (!permissions.some((permission) => can(actor, permission))) throw forbidden();
  },
];
