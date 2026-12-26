/** «جرّب الآن» في تطبيق التاجر: شحنة تجريبية تمر حتى التسليم، فيرى صاحب الحساب ما يصل نظامه */
import { apiShipmentBody, idParam, TEST_WAY, tryResultSchema } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import { stores } from "../../db/schema/index.ts";
import { allowMember, memberOf } from "../../http/member-guard.ts";
import type { App } from "../../http/module.ts";
import { newToken } from "../../lib/crypto.ts";
import { AppError, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { findKey } from "../merchant-keys/keys.service.ts";
import { loadWorker } from "../merchant-team/places.ts";
import type { TestShipments } from "./test-shipments.ts";

const SAMPLE = {
  ...{ name: "زبون للتجربة", phone: "07700000000", province: "بغداد", address: "الكرادة، تجربة" },
  cod_amount: 25_000,
};

export function tryRoute(app: App, db: Db, tests: TestShipments): void {
  app.post(
    "/api/merchant-app/keys/:id/try",
    {
      onRequest: allowMember("account.own"),
      schema: { params: idParam, response: { 200: tryResultSchema } },
    },
    async (request) => {
      const { key, storeId } = await testKeyOf(db, memberOf(request), request.params.id);
      const sample = { ...SAMPLE, reference: `TRY-${newToken().slice(0, 8)}`, store_id: storeId };
      const { shipment } = await tests.create(key, apiShipmentBody.parse(sample));
      for (const step of TEST_WAY) await tests.move(key, shipment.number, step);
      return { number: shipment.number };
    },
  );
}

/** تُنشأ باسم المفتاح نفسه، كأن نظام التاجر أرسلها */
const testKeyOf = (db: Db, owner: Member, id: number) =>
  db.asMember(owner, async (tx) => {
    const { mode } = await findKey(tx, owner.merchantId, id);
    if (mode !== "test")
      throw new AppError(409, "not_a_test_key", "التجربة بالمفتاح التجريبي وحده");
    const key = await elevated(tx, () => loadWorker(tx, id));
    if (!key) throw notFound("المفتاح");
    return { key, storeId: key.allStores ? await firstStore(tx, key) : (key.storeIds[0] ?? null) };
  });

async function firstStore(tx: Tx, { merchantId }: Member): Promise<number | null> {
  const [first] = await tx
    .select({ id: stores.id })
    .from(stores)
    .where(and(eq(stores.merchantId, merchantId), eq(stores.isActive, true)))
    .orderBy(asc(stores.id))
    .limit(1);
  return first?.id ?? null;
}
