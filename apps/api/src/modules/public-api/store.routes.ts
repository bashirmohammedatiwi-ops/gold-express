/** نظام التاجر أو منصته يقرأ متاجره ويفتح متجراً جديداً، فلا يفتحه صاحبه بيده ثم ينسخ رقمه */
import {
  type ApiStore,
  type ApiStoreAdded,
  type ApiStoreInput,
  apiStoreAddedSchema,
  apiStoreBody,
  apiStoresSchema,
} from "@dahab/shared";
import { metaOf } from "../../http/guards.ts";
import type { App } from "../../http/module.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import type { Member } from "../../lib/member.ts";
import type { KeyAuth } from "../merchant-keys/key-auth.ts";
import { type ApiGuard, keyOf, wholeAccount } from "./api-guard.ts";

/** للمفتاح الحقيقي تنفيذ وللتجريبي آخر */
export interface ApiStores {
  list: (member: Member) => Promise<ApiStore[]>;
  add: (
    member: Member,
    input: ApiStoreInput,
    meta: RequestMeta,
  ) => Promise<{ isNew: boolean; added: ApiStoreAdded }>;
}

export function storeRoutes(
  v1: App,
  guard: ApiGuard,
  storesOf: (auth: KeyAuth) => ApiStores,
): void {
  v1.get(
    "/stores",
    { onRequest: guard("shipments.read"), schema: { response: { 200: apiStoresSchema } } },
    async (request) => {
      const auth = keyOf(request);
      return { items: await storesOf(auth).list(auth.member) };
    },
  );
  v1.post(
    "/stores",
    {
      onRequest: guard("shipments.create"),
      schema: {
        body: apiStoreBody,
        response: { 200: apiStoreAddedSchema, 201: apiStoreAddedSchema },
      },
    },
    async (request, reply) => {
      const stores = storesOf(keyOf(request));
      const { isNew, added } = await stores.add(
        wholeAccount(request),
        request.body,
        metaOf(request),
      );
      return reply.status(isNew ? 201 : 200).send(added);
    },
  );
}
