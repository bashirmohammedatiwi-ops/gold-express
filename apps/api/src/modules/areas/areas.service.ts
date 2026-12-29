/** المناطق، وأي فرع يوصل إلى كل منها */
import {
  type Area,
  type areaCreateBody,
  type areaUpdateBody,
  type areaZonesBody,
  GOVERNORATES,
  PRICE_NOTICE_DAYS,
  ZONE_NAMES,
} from "@dahab/shared";
import { asc, desc, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { areas } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import { branchNameOf } from "../../lib/scope.ts";
import { branchName } from "../organization/branches.service.ts";
import { feesTo, type ZoneFees } from "../prices/price-notice.ts";

/** اسم الموقع كما يظهر في السجل */
export const zoneName = (isCenter: boolean) =>
  isCenter ? ZONE_NAMES.center : ZONE_NAMES.outskirts;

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

export async function addArea(
  tx: Tx,
  actor: Actor,
  input: z.output<typeof areaCreateBody>,
  meta: RequestMeta,
): Promise<{ id: number }> {
  const branch = await branchName(tx, input.branchId);
  const row = onlyRow(await tx.insert(areas).values(input).returning());
  await writeAudit(tx, meta, {
    actor,
    action: "area.created",
    entity: { id: row.id, label: row.name },
    after: describeArea(row, branch),
  });
  return { id: row.id };
}

/** يرجع هل تغيّر فيها شيء */
export async function changeArea(
  tx: Tx,
  actor: Actor,
  id: number,
  input: z.output<typeof areaUpdateBody>,
  meta: RequestMeta,
  fees: ZoneFees = new Map(),
): Promise<boolean> {
  // قفل لا يوقف شحنة تُسجل إلى هذه المنطقة الآن
  const [before] = await tx.select().from(areas).where(eq(areas.id, id)).for("no key update");
  if (!before) throw notFound("المنطقة");
  const next = { ...before, ...input };
  const diff = changes(
    describeArea(before, await branchName(tx, before.branchId)),
    describeArea(next, await branchName(tx, next.branchId)),
  );
  if (!diff) return false;
  const movesZone = next.governorate !== before.governorate || next.isCenter !== before.isCenter;
  const was = movesZone ? await feesTo(tx, before, fees) : new Map<string, number>();
  await tx.update(areas).set(input).where(eq(areas.id, id));
  if (movesZone) assertNoRaise(was, await feesTo(tx, next, fees));
  await writeAudit(tx, meta, {
    actor,
    action: "area.updated",
    entity: { id, label: next.name },
    ...diff,
  });
  return true;
}

/** كلها أو لا شيء. ما يرفع الأجرة يُذكر بأسمائه، فيخرجه الموظف من تحديده ويعيد */
async function setZones(
  tx: Tx,
  actor: Actor,
  { ids, isCenter }: z.output<typeof areaZonesBody>,
  meta: RequestMeta,
): Promise<{ changed: number }> {
  const chosen = await tx
    .select({ id: areas.id, name: areas.name })
    .from(areas)
    .where(inArray(areas.id, ids))
    // ترتيب واحد دائماً، فلا يوقف موظفان بعضهما
    .orderBy(asc(areas.id));
  if (chosen.length !== new Set(ids).size) throw notFound("المنطقة");
  const fees: ZoneFees = new Map();
  const raised: string[] = [];
  let changed = 0;
  for (const { id, name } of chosen) {
    try {
      if (await changeArea(tx, actor, id, { isCenter }, meta, fees)) changed++;
    } catch (error) {
      if (!(error instanceof AppError && error.fields?.isCenter)) throw error;
      raised.push(name);
    }
  }
  if (raised.length === 0) return { changed };
  const others = raised.length > MOST_NAMED ? ` و${raised.length - MOST_NAMED} غيرها` : "";
  throw new AppError(
    409,
    "raises_fees",
    `لم يتغير شيء. هذا يرفع الأجرة، والرفع يحتاج إشعار التجار قبل ${PRICE_NOTICE_DAYS} يوماً. أخرجها من تحديدك: ${raised.slice(0, MOST_NAMED).join("، ")}${others}`,
  );
}
const MOST_NAMED = 5;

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
    return this.#db.asActor(actor, (tx) => addArea(tx, actor, input, meta));
  }

  async update(
    actor: Actor,
    id: number,
    input: z.output<typeof areaUpdateBody>,
    meta: RequestMeta,
  ): Promise<void> {
    await this.#db.asActor(actor, (tx) => changeArea(tx, actor, id, input, meta));
  }

  setZones(actor: Actor, input: z.output<typeof areaZonesBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, (tx) => setZones(tx, actor, input, meta));
  }
}
