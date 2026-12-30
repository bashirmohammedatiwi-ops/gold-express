import type { FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { actorOf } from "../../http/guards.ts";
import { AppError } from "../../lib/errors.ts";

export const ticketReadHeaders = z.looseObject({ "x-expected-user-id": z.uuid().optional() });

/** هوية الحساب من الجلسة. ترويسة الشاشة تمنع عرض رد لحساب آخر بعد تبديل الدخول. */
export function ticketReader(request: FastifyRequest, reply: FastifyReply) {
  reply.header("Cache-Control", "no-store");
  const actor = actorOf(request);
  const expected = request.headers["x-expected-user-id"];
  if (expected !== undefined && expected !== actor.id)
    throw new AppError(409, "work_changed", "تغيّر حساب الموظف. افتح التذكرة من جديد.");
  return actor;
}
