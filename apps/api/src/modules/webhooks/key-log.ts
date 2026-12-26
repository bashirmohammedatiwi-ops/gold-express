/** آخر ما أرسله نظام التاجر بهذا المفتاح، وآخر ما أرسلناه إليه */
import type { KeyLog } from "@dahab/shared";
import { desc, eq } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { apiEvents, apiRequests, webhookDeliveries } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { findKey } from "../merchant-keys/keys.service.ts";

const LINES = 50;

export function readKeyLog(db: Db, member: Member, keyId: number): Promise<KeyLog> {
  return db.asMember(member, async (tx) => {
    await findKey(tx, member.merchantId, keyId);
    const requests = await tx
      .select()
      .from(apiRequests)
      .where(eq(apiRequests.keyId, keyId))
      .orderBy(desc(apiRequests.id))
      .limit(LINES);
    const deliveries = await tx
      .select({
        row: webhookDeliveries,
        type: apiEvents.type,
        at: apiEvents.at,
        data: apiEvents.data,
      })
      .from(webhookDeliveries)
      .innerJoin(apiEvents, eq(apiEvents.id, webhookDeliveries.eventId))
      .where(eq(webhookDeliveries.keyId, keyId))
      .orderBy(desc(webhookDeliveries.id))
      .limit(LINES);
    return {
      requests: requests.map(({ id, at, method, path, status, code, note, ms }) => ({
        ...{ id, at: at.toISOString(), method, path, status, code, note, ms },
      })),
      deliveries: deliveries.map(({ row, type, at, data }) => ({
        ...{ id: row.id, at: at.toISOString(), type, status: row.status },
        ...{ attempts: row.attempts, error: row.error, httpStatus: row.httpStatus, ms: row.ms },
        number: typeof data.number === "string" ? data.number : null,
        nextAt: row.status === "waiting" ? row.nextAt.toISOString() : null,
      })),
    };
  });
}
