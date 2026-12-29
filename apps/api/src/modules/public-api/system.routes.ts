/** ما يحتاجه نظام ليرتبط وحده: لمن المفتاح، وأين تصله الإشعارات */
import { apiAccountSchema, apiWebhookBody, apiWebhookSchema, memberCan } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { type Db, onlyRow } from "../../db/client.ts";
import { merchants } from "../../db/schema/index.ts";
import { metaOf } from "../../http/guards.ts";
import { type App, done, ok } from "../../http/module.ts";
import type { WebhooksService } from "../webhooks/webhooks.service.ts";
import { type ApiGuard, keyOf } from "./api-guard.ts";
import { openStores } from "./api-place.ts";
import { storesForTest } from "./test-stores.ts";

export function systemRoutes(v1: App, guard: ApiGuard, db: Db, webhooks: WebhooksService): void {
  const onRequest = guard("shipments.read", "money.use");
  v1.get(
    "/account",
    { onRequest, schema: { response: { 200: apiAccountSchema } } },
    async (request) => {
      const { member, mode } = keyOf(request);
      return db.asMember(member, async (tx) => {
        const isIt = eq(merchants.id, member.merchantId);
        const { name } = onlyRow(
          await tx.select({ name: merchants.name }).from(merchants).where(isIt),
        );
        return {
          ...{ name, mode, is_active: member.isMerchantActive },
          stores: await (mode === "live" ? openStores : storesForTest)(tx, member),
          can: {
            create_shipments: memberCan(member, "shipments.create"),
            see_fees: memberCan(member, "fee.read"),
          },
        };
      });
    },
  );
  v1.put(
    "/webhook",
    { onRequest, schema: { body: apiWebhookBody, response: { 200: apiWebhookSchema } } },
    async (request, reply) => {
      const { url } = request.body;
      const secret = await webhooks.connect(keyOf(request).member, url, metaOf(request));
      return reply.header("Cache-Control", "no-store").send({ url, secret });
    },
  );
  v1.delete("/webhook", { onRequest, schema: { response: { 200: ok } } }, async (request) => {
    await webhooks.disconnect(keyOf(request).member, metaOf(request));
    return done;
  });
}
