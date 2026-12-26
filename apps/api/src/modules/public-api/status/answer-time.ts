/**
 * كم أخذ الجواب منا. مرسل بطيء يطيل وصول طلبه، وقارئ بطيء يطيل وصول جوابه، وليس أي منهما
 * بطئاً عندنا.
 */
import type { FastifyRequest } from "fastify";
import type { App } from "../../../http/module.ts";

export function timeAnswers(
  v1: App,
  add: (request: FastifyRequest, status: number, ms: number) => void,
): void {
  const clocks = new WeakMap<FastifyRequest, Clock>();
  const now = () => performance.now();

  v1.addHook("onRequest", async (request) => {
    clocks.set(request, { start: now(), waitingSince: null, waited: 0 });
  });
  v1.addHook("preParsing", async (request) => {
    const clock = clocks.get(request);
    if (clock) clock.waitingSince = now();
  });
  v1.addHook("preValidation", async (request) => {
    const clock = clocks.get(request);
    if (clock) stopWaiting(clock, now());
  });
  v1.addHook("onSend", async (request, reply) => {
    const clock = clocks.get(request);
    if (!clock) return;
    // ما لا يُقرأ جسمه لا يصل فحص حقوله، وكل ما بعد بدايته انتظار
    stopWaiting(clock, now());
    add(request, reply.statusCode, now() - clock.start - clock.waited);
  });
}

interface Clock {
  start: number;
  /** ننتظر بقية الطلب منذ */
  waitingSince: number | null;
  waited: number;
}
function stopWaiting(clock: Clock, at: number): void {
  if (clock.waitingSince === null) return;
  clock.waited = at - clock.waitingSince;
  clock.waitingSince = null;
}
