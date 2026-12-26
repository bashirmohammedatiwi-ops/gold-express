/** سجل طلبات المفتاح: كل ما غيّر شيئاً، وكل ما رُفض. القراءة الناجحة لا تُكتب، فهي كل دقيقة */
import { maskPhone } from "@dahab/shared";
import { lt } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Db } from "../../db/client.ts";
import { apiRequests } from "../../db/schema/index.ts";
import { hideTokens } from "../../http/hide-tokens.ts";

export const LOG_DAYS = 7;

export const noteOf = ({ reference, number, phone }: Record<string, string | null>): string =>
  [reference, number, phone && maskPhone(phone)].filter(Boolean).join(" · ");

export async function logRequest(
  db: Db,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  const { keyAuth, method, apiCode, apiNote } = request;
  if (!keyAuth || (method === "GET" && reply.statusCode < 400)) return;
  await db.asSystem((tx) =>
    tx.insert(apiRequests).values({
      ...{ keyId: keyAuth.member.id, method, code: apiCode, note: apiNote },
      path: hideTokens(request.url.split("?")[0] ?? "").slice(0, 200),
      status: reply.statusCode,
      ms: Math.round(reply.elapsedTime),
    }),
  );
}

export const deleteOldRequests = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const before = new Date(Date.now() - LOG_DAYS * 86_400_000);
    await tx.delete(apiRequests).where(lt(apiRequests.at, before));
  });
