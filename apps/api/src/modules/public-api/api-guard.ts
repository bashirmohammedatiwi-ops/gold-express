/** من صاحب الطلب في واجهة الربط، وما يستطيعه مفتاحه */
import { idText, MERCHANT_HEADER, type MemberPower, memberCan } from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import type { Db } from "../../db/client.ts";
import type { Member } from "../../lib/member.ts";
import { type KeyAuth, keyOwner } from "../merchant-keys/key-auth.ts";
import { actFor } from "../partners/act-for.ts";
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
    const auth = await keyOwner(db, secret, request.ip);
    request.keyAuth = auth;
    const isAllowed = (member: Member) => anyOf.some((power) => memberCan(member, power));
    if (!isAllowed(auth.member)) throw new ApiProblem(403, "key_not_allowed");
    const merchantId = merchantIn(request);
    if (merchantId === null) return;
    if (auth.mode !== "live") throw new ApiProblem(403, "live_key_only");
    request.keyAuth = { ...auth, member: await actFor(db, auth.member, merchantId) };
    if (!isAllowed(request.keyAuth.member)) throw new ApiProblem(403, "key_not_allowed");
  };

/** الشريك يقول باسم أي تاجر. مفتاح لمتجر واحد لا يعمل باسم غيره */
function merchantIn({ headers }: FastifyRequest): number | null {
  const said = headers[MERCHANT_HEADER.toLowerCase()];
  if (said === undefined) return null;
  const merchantId = idText.safeParse(said);
  if (!merchantId.success) throw new ApiProblem(404, "unknown_merchant");
  return merchantId.data;
}
export type ApiGuard = ReturnType<typeof createApiGuard>;

/** مفتاح لمتاجر بعينها لا يفتح حساباً ولا متجراً */
export function wholeAccount(request: FastifyRequest): Member {
  const { member } = keyOf(request);
  if (!member.allStores) throw new ApiProblem(403, "key_not_allowed");
  return member;
}

/** ما يحرك عملنا الحقيقي: مندوب يخرج، وقضية تُفتح، ومال يُقرأ */
export const forLiveKeys =
  (guard: ApiGuard): ApiGuard =>
  (...anyOf) =>
  async (request) => {
    await guard(...anyOf)(request);
    if (keyOf(request).mode !== "live") throw new ApiProblem(403, "live_key_only");
  };
