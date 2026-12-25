/**
 * أقل سعر يوافق عليه مدير الفرع. رفعه يسري فوراً ولا يغير اتفاقاً سارياً، بل يُظهره في قائمة المخالف.
 * إنزاله، أو تحديده لأول مرة، يسمح بما كان يحتاج شخصاً ثانياً، فيحتاج هو نفسه شخصاً ثانياً.
 */
import {
  type decisionBody,
  type FloorRequest,
  GOVERNORATES,
  type PriceFloor,
  type priceFloorBody,
} from "@dahab/shared";
import { asc, eq, getTableColumns, type SQL, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { floorRequests, priceFloors } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { notFound } from "../../lib/errors.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { zoneName } from "../areas/areas.service.ts";
import { branchName } from "../organization/branches.service.ts";
import { decisionOn } from "../prices/approval.ts";

type Floor = Pick<
  typeof priceFloors.$inferSelect,
  "kind" | "originBranchId" | "governorate" | "isCenter" | "minFee"
>;

const floorOf = (input: z.output<typeof priceFloorBody>): Floor =>
  input.kind === "return"
    ? { ...input, originBranchId: null, governorate: null, isCenter: null }
    : input;

/** الحد الذي يعمل الآن للوجهة: حد الفرع، ثم حد كل الفروع */
const currentFee = (
  origin: PgColumn | number | null,
  governorate: PgColumn | string | null,
  isCenter: PgColumn | boolean | null,
): SQL<string | null> =>
  sql`case when ${governorate}::text is null
    then (select f.min_fee from price_floors f where f.kind = 'return')
    else floor_of(${origin}::int, ${governorate}::text, ${isCenter}::boolean) end`;

export class PriceFloorsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<PriceFloor[]> {
    return this.#db.asActor(actor, (tx) =>
      tx
        .select({
          kind: priceFloors.kind,
          originBranchId: priceFloors.originBranchId,
          originBranchName: branchNameOf(priceFloors.originBranchId),
          governorate: priceFloors.governorate,
          isCenter: priceFloors.isCenter,
          minFee: priceFloors.minFee,
        })
        .from(priceFloors)
        .orderBy(asc(priceFloors.governorate), asc(priceFloors.id)),
    );
  }

  set(
    actor: Actor,
    input: z.output<typeof priceFloorBody>,
    meta: RequestMeta,
  ): Promise<{ waits: boolean }> {
    return this.#db.asActor(actor, async (tx) => {
      const floor = floorOf(input);
      // الحدود تتغير واحداً بعد آخر، فلا يمر إنزال لأنه قرأ حداً أقدم
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('price_floors'))`);
      const { rows } = await tx.execute<{ fee: string | null }>(
        sql`select ${currentFee(floor.originBranchId, floor.governorate, floor.isCenter)} as fee`,
      );
      const { fee } = onlyRow(rows);
      if (fee !== null && floor.minFee >= Number(fee)) {
        await save(tx, floor);
        await writeAudit(tx, meta, {
          actor,
          action: "price.floor_set",
          entity: entityOf(floor),
          before: { fee: Number(fee) },
          after: await describe(tx, floor),
        });
        return { waits: false };
      }
      await tx
        .insert(floorRequests)
        .values({ ...floor, preparedBy: actor.id, preparedByName: actor.fullName });
      await writeAudit(tx, meta, {
        actor,
        action: "price.floor_requested",
        entity: entityOf(floor),
        before: fee === null ? null : { fee: Number(fee) },
        after: await describe(tx, floor),
      });
      return { waits: true };
    });
  }

  listRequests(actor: Actor): Promise<FloorRequest[]> {
    return this.#db.asActor(actor, async (tx) => {
      const rows = await tx
        .select({
          ...getTableColumns(floorRequests),
          originBranchName: branchNameOf(floorRequests.originBranchId),
          currentFee: currentFee(
            floorRequests.originBranchId,
            floorRequests.governorate,
            floorRequests.isCenter,
          ),
        })
        .from(floorRequests)
        .where(eq(floorRequests.status, "pending"))
        .orderBy(asc(floorRequests.id));
      return rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        originBranchId: row.originBranchId,
        originBranchName: row.originBranchName,
        governorate: row.governorate,
        isCenter: row.isCenter,
        minFee: row.minFee,
        currentFee: row.currentFee === null ? null : Number(row.currentFee),
        preparedByName: row.preparedByName,
        preparedAt: row.preparedAt.toISOString(),
        isMine: row.preparedBy === actor.id,
      }));
    });
  }

  decide(
    actor: Actor,
    id: number,
    decision: z.output<typeof decisionBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [request] = await tx
        .select()
        .from(floorRequests)
        .where(eq(floorRequests.id, id))
        .for("update");
      if (!request) throw notFound("الطلب");
      await tx
        .update(floorRequests)
        .set(decisionOn(actor, request, decision))
        .where(eq(floorRequests.id, id));
      const { approve, note } = decision;
      if (approve) await save(tx, request);
      await writeAudit(tx, meta, {
        actor,
        action: approve ? "price.floor_approved" : "price.floor_rejected",
        entity: entityOf(request),
        after: { ...(await describe(tx, request)), ...(note ? { note } : {}) },
      });
    });
  }
}

const entityOf = ({ kind }: Floor) => ({
  id: kind,
  label: kind === "return" ? "أجرة الراجع" : "التوصيل",
});

const describe = async (tx: Tx, { originBranchId, governorate, isCenter, minFee }: Floor) => ({
  ...(governorate !== null &&
    isCenter !== null && {
      origin:
        originBranchId === null
          ? "كل الفروع"
          : await branchName(tx, originBranchId, "originBranchId"),
      governorate: GOVERNORATES[governorate],
      center: zoneName(isCenter),
    }),
  fee: minFee,
});

const save = (tx: Tx, { kind, originBranchId, governorate, isCenter, minFee }: Floor) =>
  tx
    .insert(priceFloors)
    .values({ kind, originBranchId, governorate, isCenter, minFee })
    .onConflictDoUpdate({
      target: [
        priceFloors.kind,
        priceFloors.originBranchId,
        priceFloors.governorate,
        priceFloors.isCenter,
      ],
      set: { minFee, updatedAt: new Date() },
    });
