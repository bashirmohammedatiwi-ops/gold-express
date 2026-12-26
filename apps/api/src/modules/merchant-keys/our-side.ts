/** مفاتيح التاجر عندنا: نراها، ونوقف واحداً إذا طلب صاحب الحساب أو رأينا خطراً. إنشاؤها له وحده */
import type { MerchantKey } from "@dahab/shared";
import { type Db, elevated } from "../../db/client.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import type { Events } from "../../lib/events.ts";
import { merchantAt } from "../merchant-team/our-side.ts";
import { endKey, findKey, readKeys } from "./keys.service.ts";

export const keysOfMerchant = (db: Db, actor: Actor, merchantId: number): Promise<MerchantKey[]> =>
  db.asActor(actor, async (tx) => {
    await merchantAt(tx, actor, merchantId);
    return elevated(tx, () => readKeys(tx, merchantId));
  });

export const stopKeyFromHere = (
  db: Db,
  events: Pick<Events, "member">,
  actor: Actor,
  { id: merchantId, keyId, note }: { id: number; keyId: number; note: string },
  meta: RequestMeta,
): Promise<void> =>
  db.asActor(actor, async (tx) => {
    const { branchId } = await merchantAt(tx, actor, merchantId);
    const { name } = await elevated(tx, async () => {
      const key = await findKey(tx, merchantId, keyId);
      await endKey(tx, keyId, "support", null);
      return key;
    });
    await writeAudit(tx, meta, {
      ...{ actor, merchantId, branchId, action: "key.stopped" },
      entity: { id: keyId, label: name },
      after: { reason: note },
    });
    await events.member(tx, keyId);
  });
