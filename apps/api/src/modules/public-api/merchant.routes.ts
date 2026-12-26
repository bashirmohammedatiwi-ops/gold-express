/** نظام الشريك يضيف تجاره. بعدها يعمل باسم أي منهم بترويسة Dahab-Merchant */
import {
  apiMerchantBody,
  apiMerchantSchema,
  apiMerchantsQuery,
  apiMerchantsSchema,
} from "@dahab/shared";
import type { FastifyRequest } from "fastify";
import type { Db } from "../../db/client.ts";
import { metaOf } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { Member } from "../../lib/member.ts";
import { toApiMerchant } from "../partners/link-end.ts";
import { PartnerLinks } from "../partners/partner-links.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { ApiProblem } from "./api-problem.ts";

export function merchantRoutes(v1: App, liveOnly: ApiGuard, db: Db): void {
  const links = new PartnerLinks(db);
  const onRequest = liveOnly("shipments.create");
  v1.get(
    "/merchants",
    {
      onRequest,
      schema: { querystring: apiMerchantsQuery, response: { 200: apiMerchantsSchema } },
    },
    async (request) => {
      const { items, next } = await links.list(wholeAccount(request), request.query);
      return { items: items.map(toApiMerchant), next };
    },
  );
  v1.post(
    "/merchants",
    {
      onRequest,
      schema: {
        body: apiMerchantBody,
        response: { 200: apiMerchantSchema, 201: apiMerchantSchema },
      },
    },
    async (request, reply) => {
      const { isNew, link } = await links.add(wholeAccount(request), request.body, metaOf(request));
      return reply.status(isNew ? 201 : 200).send(toApiMerchant(link));
    },
  );
}

/** مفتاح متجر واحد لا يفتح حسابات */
function wholeAccount(request: FastifyRequest): Member {
  const { member } = keyOf(request);
  if (!member.allStores) throw new ApiProblem(403, "key_not_allowed");
  return member;
}
