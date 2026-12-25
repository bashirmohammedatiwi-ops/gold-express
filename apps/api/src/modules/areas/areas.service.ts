/** المناطق، وأي فرع يوصل إلى كل منها */
import {
  type Area,
  type areaCreateBody,
  type areaUpdateBody,
  GOVERNORATES,
  PRICE_NOTICE_DAYS,
} from "@dahab/shared";
import { asc, desc, eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { invalidField, notFound } from "../../lib/errors.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { branchName } from "../organization/branches.service.ts";
import { feesTo } from "../prices/price-notice.ts";

/** اسم الموقع كما يظهر في السجل */
export const zoneName = (isCenter: boolean) => (isCenter ? "مركز المحافظة" : "أطراف المحافظة");

function describeArea(area: typeof areas.$inferSelect, branch: string) {
  return {
    name: area.name,
    governorate: GOVERNORATES[area.governorate],
    center: zoneName(area.isCenter),
    branch,
    isActive: area.isActive,
  };
}

/** تغيير موقع المنطقة يغيّر أجرتها فوراً على كل من يرسل إليها */
function assertNoRaise(before: Map<string, number>, after: Map<string, number>): void {
  if ([...after].some(([sender, fee]) => fee > (before.get(sender) ?? fee))) {
    throw invalidField(
      "isCenter",
      `هذا التغيير يرفع أجرة المنطقة، والرفع يحتاج إشعار التجار قبل ${PRICE_NOTICE_DAYS} يوماً`,
    );
  }
}

export class AreasService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<Area[]> {
    return this.#db.asActor(actor, (tx) =>
      tx
        .select({
          id: areas.id,
          governorate: areas.governorate,
          name: areas.name,
          isCenter: areas.isCenter,
          branchId: areas.branchId,
          branchName: branchNameOf(areas.branchId),
          isActive: areas.isActive,
        })
        .from(areas)
        .orderBy(asc(areas.governorate), desc(areas.isCenter), asc(areas.name)),
    );
  }

  create(actor: Actor, input: z.output<typeof areaCreateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const branch = await branchName(tx, input.branchId);
      const row = onlyRow(await tx.insert(areas).values(input).returning());
      await writeAudit(tx, meta, {
        actor,
        action: "area.created",
        entity: { id: row.id, label: row.name },
        after: describeArea(row, branch),
      });
      return { id: row.id };
    });
  }

  update(actor: Actor, id: number, input: z.output<typeof areaUpdateBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const [before] = await tx.select().from(areas).where(eq(areas.id, id)).for("update");
      if (!before) throw notFound("المنطقة");
      const next = { ...before, ...input };
      const diff = changes(
        describeArea(before, await branchName(tx, before.branchId)),
        describeArea(next, await branchName(tx, next.branchId)),
      );
      if (!diff) return;
      const movesZone =
        next.governorate !== before.governorate || next.isCenter !== before.isCenter;
      const was = movesZone ? await feesTo(tx, id) : new Map<string, number>();
      await tx.update(areas).set(input).where(eq(areas.id, id));
      if (movesZone) assertNoRaise(was, await feesTo(tx, id));
      await writeAudit(tx, meta, {
        actor,
        action: "area.updated",
        entity: { id, label: next.name },
        ...diff,
      });
    });
  }
}
