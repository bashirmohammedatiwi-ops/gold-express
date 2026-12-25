/** أقل سعر يوافق عليه مدير الفرع. رفعه لا يغير اتفاقاً سارياً، بل يُظهره في قائمة المخالف */
import { GOVERNORATES, type PriceFloor, type priceFloorBody } from "@dahab/shared";
import { and, asc, eq, sql } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { priceFloors } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { zoneName } from "../areas/areas.service.ts";
import { branchName } from "../organization/branches.service.ts";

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

  set(actor: Actor, input: z.output<typeof priceFloorBody>, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const target =
        input.kind === "return"
          ? { kind: input.kind, originBranchId: null, governorate: null, isCenter: null }
          : {
              kind: input.kind,
              originBranchId: input.originBranchId,
              governorate: input.governorate,
              isCenter: input.isCenter,
            };
      const same = (column: PgColumn, value: string | number | boolean | null) =>
        sql`${column} is not distinct from ${value}`;
      const [before] = await tx
        .select({ minFee: priceFloors.minFee })
        .from(priceFloors)
        .where(
          and(
            eq(priceFloors.kind, target.kind),
            same(priceFloors.originBranchId, target.originBranchId),
            same(priceFloors.governorate, target.governorate),
            same(priceFloors.isCenter, target.isCenter),
          ),
        );
      if (before?.minFee === input.minFee) return;
      const { minFee } = input;
      await tx
        .insert(priceFloors)
        .values({ ...target, minFee })
        .onConflictDoUpdate({
          target: [
            priceFloors.kind,
            priceFloors.originBranchId,
            priceFloors.governorate,
            priceFloors.isCenter,
          ],
          set: { minFee, updatedAt: new Date() },
        });
      const origin =
        target.originBranchId === null
          ? "كل الفروع"
          : await branchName(tx, target.originBranchId, "originBranchId");
      await writeAudit(tx, meta, {
        actor,
        action: "price.floor_set",
        entity: { id: target.kind, label: target.kind === "return" ? "أجرة الراجع" : "التوصيل" },
        before: before ? { fee: before.minFee } : null,
        after:
          input.kind === "return"
            ? { fee: minFee }
            : {
                origin,
                governorate: GOVERNORATES[input.governorate],
                center: zoneName(input.isCenter),
                fee: minFee,
              },
      });
    });
  }
}
