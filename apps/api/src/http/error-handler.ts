/** كل خطأ يصل إلى التطبيقات بشكل واحد: رمز، ورسالة للموظف، وحقول */
import type { FastifyReply, FastifyRequest } from "fastify";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { AppError, fromDatabase } from "../lib/errors.ts";

export function handleError(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  const known = error instanceof AppError ? error : fromDatabase(error, request.log);
  if (known) {
    const { status, code, message, fields, choices, cause } = known;
    // عطل عند غيرنا: لصاحب الطلب جواب مفهوم، والسبب في السجل
    if (status >= 500 && cause) request.log.error(cause, code);
    return reply.status(status).send({ code, message, fields, choices });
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
  return reply.status(500).send({ code: "internal", message: "حدث خطأ في النظام. حاول مرة ثانية" });
}
