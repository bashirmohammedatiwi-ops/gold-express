/** قراءة ما حدث منذ آخر مرة، لمن لا يستقبل الإشعارات أو فاته بعضها */
import {
  API_EVENT_TYPES,
  API_EVENTS,
  type ApiEvent,
  type ApiEvents,
  type ApiEventType,
  type apiEventsQuery,
  EVENT_DAYS,
  type KeyMode,
  type MemberPower,
  memberCan,
} from "@dahab/shared";
import { and, asc, eq, inArray, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { apiEvents } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";

/** ما بقيت معاملة أقدم منه مفتوحة لا يُقرأ بعد: قد يظهر قبله ما لم يُحفظ، فيفوت من مرّ عليه */
export const IS_SETTLED = sql`${apiEvents.xact} < pg_snapshot_xmin(pg_current_snapshot())`;

const typesFor = (can: (power: MemberPower) => boolean): ApiEventType[] =>
  API_EVENT_TYPES.filter((type) => API_EVENTS[type].powers.some(can));

type EventRow = Pick<typeof apiEvents.$inferSelect, "id" | "type" | "at" | "data" | "merchantId">;
export const toApiEvent = ({ id, type, at, data, merchantId }: EventRow): ApiEvent => ({
  ...{ id, type, data },
  created_at: at.toISOString(),
  merchant_id: merchantId,
});

export function readEvents(
  db: Db,
  member: Member,
  mode: KeyMode,
  { after, limit }: z.output<typeof apiEventsQuery>,
): Promise<ApiEvents> {
  const [xact, id] = after?.split(".") ?? [];
  const types = typesFor((power) => memberCan(member, power));
  return db.asSystem(async (tx) => {
    const rows = await tx
      .select()
      .from(apiEvents)
      .where(
        and(
          sql`${apiEvents.merchantId} in (select merchant_id from event_sources(${member.id}))`,
          eq(apiEvents.mode, mode),
          inArray(apiEvents.type, types),
          member.allStores ? undefined : inArray(apiEvents.storeId, [...member.storeIds]),
          IS_SETTLED,
          after === undefined
            ? undefined
            : sql`(${apiEvents.xact}, ${apiEvents.id}) > (${xact}::xid8, ${id}::bigint)`,
        ),
      )
      .orderBy(asc(apiEvents.xact), asc(apiEvents.id))
      .limit(limit + 1);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return {
      items: items.map(toApiEvent),
      next: last ? `${last.xact}.${last.id}` : (after ?? null),
      has_more: rows.length > limit,
    };
  });
}

/** وما أُرسل منها يُحذف معها */
export const deleteOldEvents = (db: Db): Promise<void> =>
  db.asSystem(async (tx) => {
    const before = new Date(Date.now() - EVENT_DAYS * 86_400_000);
    await tx.delete(apiEvents).where(lt(apiEvents.at, before));
  });
