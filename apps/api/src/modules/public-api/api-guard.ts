/** من صاحب الطلب في واجهة الربط، وما يستطيعه مفتاحه */
import { type MemberPower, memberCan } from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import type { Db } from "../../db/client.ts";
import { type KeyAuth, keyOwner } from "../merchant-keys/key-auth.ts";
import { ApiProblem } from "./api-problem.ts";

declare module "fastify" {
  interface FastifyRequest {
    keyAuth: KeyAuth | null;
    /** لسجل الطلبات */
    apiCode: string | null;
    apiNote: string | null;
  }
}

export function keyOf({ keyAuth }: FastifyRequest): KeyAuth {
  if (!keyAuth) throw new ApiProblem(401, "bad_key");
  return keyAuth;
}

export const createApiGuard =
  (db: Db) =>
  (...anyOf: [MemberPower, ...MemberPower[]]) =>
  async (request: FastifyRequest): Promise<void> => {
    const [, secret] = /^Bearer (\S+)$/i.exec(request.headers.authorization ?? "") ?? [];
    request.keyAuth = await keyOwner(db, secret, request.ip);
    const { member } = request.keyAuth;
    if (!anyOf.some((power) => memberCan(member, power))) {
      throw new ApiProblem(403, "key_not_allowed");
    }
  };
export type ApiGuard = ReturnType<typeof createApiGuard>;

/** ما يحرك عملنا الحقيقي: مندوب يخرج، وقضية تُفتح، ومال يُقرأ */
export const forLiveKeys =
  (guard: ApiGuard): ApiGuard =>
  (...anyOf) =>
  async (request) => {
    await guard(...anyOf)(request);
    if (keyOf(request).mode !== "live") throw new ApiProblem(403, "live_key_only");
  };
