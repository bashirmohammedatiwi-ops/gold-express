/** ماذا تعني حالات الشركة عندنا، وما وصل منها ولم نعرفه أو لم يمكن أن يحدث */
import type { CarrierStatuses, carrierStatusesBody } from "@dahab/shared";
import { and, desc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import {
  carrierParcels,
  carrierStatuses,
  carrierUpdates,
  shipments,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { inBranches } from "../../lib/scope.ts";
import { carrierOf } from "./carrier-file.ts";
import type { NewsReader } from "./carrier-news.ts";
import { assertOffice, manages } from "./carrier-rights.ts";

const REFUSED_SHOWN = 50;
const REPLAY_AT_ONCE = 200;
const IS_WAITING = and(eq(carrierUpdates.status, "unknown"), isNull(carrierUpdates.seenAt));
const IS_EARLY_NO_MORE = and(
  eq(carrierUpdates.status, "early"),
  ne(carrierParcels.status, "listed"),
);

export class CarrierStatusesService {
  readonly #db: Db;
  readonly #news: NewsReader;

  constructor(db: Db, news: NewsReader) {
    this.#db = db;
    this.#news = news;
  }

  get(actor: Actor, carrierId: number): Promise<CarrierStatuses> {
    return this.#db.asActor(actor, async (tx) => {
      await carrierOf(tx, carrierId);
      return { statuses: await statusesOf(tx, carrierId), refused: await refusedOf(tx, carrierId) };
    });
  }

  /** معنى جديد لحالة معروفة يسري على ما يأتي. وما كان بلا معنى يُطبق الآن بترتيب وصوله */
  async save(
    actor: Actor,
    carrierId: number,
    { statuses }: z.output<typeof carrierStatusesBody>,
    meta: RequestMeta,
  ): Promise<{ applied: number }> {
    assertOffice(manages(actor));
    await this.#db.asActor(actor, async (tx) => {
      const { name } = await carrierOf(tx, carrierId);
      await saveMeanings(tx, carrierId, statuses);
      await writeAudit(tx, meta, {
        ...{ actor, action: "carrier.statuses_saved", entity: { id: carrierId, label: name } },
        after: Object.fromEntries(statuses.map(({ code, meaning }) => [code, meaning])),
      });
    });
    return { applied: await this.replayKnown(carrierId) };
  }

  /**
   * ما عرفنا معناه، وما سبق تسليمنا إياها ثم سلّمناها. كل خبر في معاملته، فلا يوقف واحد غيره.
   * والمهمة تعيده لكل الشركات إذا توقف السيرفر في وسطه.
   */
  async replayKnown(carrierId?: number): Promise<number> {
    const waiting = await this.#db.asSystem((tx) =>
      tx
        .select({ id: carrierUpdates.id })
        .from(carrierUpdates)
        .innerJoin(
          carrierStatuses,
          and(
            eq(carrierStatuses.carrierId, carrierUpdates.carrierId),
            eq(carrierStatuses.code, carrierUpdates.code),
          ),
        )
        .innerJoin(carrierParcels, eq(carrierParcels.id, carrierUpdates.parcelId))
        .where(
          and(
            or(and(IS_WAITING, isNotNull(carrierStatuses.meaning)), IS_EARLY_NO_MORE),
            carrierId === undefined ? undefined : eq(carrierUpdates.carrierId, carrierId),
          ),
        )
        .orderBy(carrierUpdates.id)
        .limit(REPLAY_AT_ONCE),
    );
    for (const { id } of waiting) await this.#db.asSystem((tx) => this.#news.replay(tx, id));
    return waiting.length;
  }

  /** قرأ أحد الخبر المرفوض، فلا يبقى في قائمته */
  see(actor: Actor, updateId: number): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [update] = await tx
        .select({ id: carrierUpdates.id })
        .from(carrierUpdates)
        .where(and(eq(carrierUpdates.id, updateId), inBranches(actor, carrierUpdates.branchId)));
      if (!update) throw notFound("الخبر");
      await elevated(tx, () =>
        tx
          .update(carrierUpdates)
          .set({ seenBy: actor.id, seenAt: new Date() })
          .where(and(eq(carrierUpdates.id, updateId), eq(carrierUpdates.status, "refused"))),
      );
    });
  }
}

export const saveMeanings = (
  tx: Tx,
  carrierId: number,
  statuses: z.output<typeof carrierStatusesBody>["statuses"],
) =>
  elevated(tx, () =>
    tx
      .insert(carrierStatuses)
      .values(statuses.map((status) => ({ carrierId, ...status })))
      .onConflictDoUpdate({
        target: [carrierStatuses.carrierId, carrierStatuses.code],
        set: { meaning: sql`excluded.meaning`, reason: sql`excluded.reason` },
      }),
  );

/** بلا معنى أولاً، ثم الأقدم */
async function statusesOf(tx: Tx, carrierId: number): Promise<CarrierStatuses["statuses"]> {
  const seen = tx
    .select({
      code: carrierUpdates.code,
      waiting: sql<number>`count(distinct ${carrierUpdates.parcelId})::int`.as("waiting"),
    })
    .from(carrierUpdates)
    .where(and(eq(carrierUpdates.carrierId, carrierId), IS_WAITING))
    .groupBy(carrierUpdates.code)
    .as("seen");
  const rows = await tx
    .select({
      code: carrierStatuses.code,
      meaning: carrierStatuses.meaning,
      reason: carrierStatuses.reason,
      waiting: sql<number>`coalesce(${seen.waiting}, 0)::int`,
      firstSeenAt: carrierStatuses.firstSeenAt,
    })
    .from(carrierStatuses)
    .leftJoin(seen, eq(seen.code, carrierStatuses.code))
    .where(eq(carrierStatuses.carrierId, carrierId))
    .orderBy(isNotNull(carrierStatuses.meaning), carrierStatuses.firstSeenAt, carrierStatuses.code);
  return rows.map((row) => ({ ...row, firstSeenAt: row.firstSeenAt.toISOString() }));
}

const isRefusedOf = (carrierId: number) =>
  and(
    eq(carrierUpdates.carrierId, carrierId),
    eq(carrierUpdates.status, "refused"),
    isNull(carrierUpdates.seenAt),
  );
export const countRefused = (tx: Tx, carrierId: number) =>
  tx.$count(carrierUpdates, isRefusedOf(carrierId));

async function refusedOf(tx: Tx, carrierId: number): Promise<CarrierStatuses["refused"]> {
  const rows = await tx
    .select({
      id: carrierUpdates.id,
      number: shipments.number,
      code: carrierUpdates.code,
      saidAt: carrierUpdates.saidAt,
      problem: carrierUpdates.problem,
    })
    .from(carrierUpdates)
    .innerJoin(carrierParcels, eq(carrierParcels.id, carrierUpdates.parcelId))
    .innerJoin(shipments, eq(shipments.id, carrierParcels.shipmentId))
    .where(isRefusedOf(carrierId))
    .orderBy(desc(carrierUpdates.id))
    .limit(REFUSED_SHOWN);
  return rows.map((row) => ({
    ...row,
    saidAt: row.saidAt.toISOString(),
    problem: row.problem ?? "",
  }));
}
