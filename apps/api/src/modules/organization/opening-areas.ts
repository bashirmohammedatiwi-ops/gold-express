/**
 * مناطق فرع لم يبدأ. لو انتقلت إليه قبل بدايته لتوقف التوصيل إليها، فتبقى عند من يوصل إليها الآن
 * ومعها اسم الفرع المنتظر، وتنتقل كلها في معاملة بدايته.
 */
import { can } from "@dahab/shared";
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import { areas, branches } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField } from "../../lib/errors.ts";
import { branchNameOf } from "../../lib/scope.ts";

type Waiting = Pick<typeof branches.$inferSelect, "id" | "name" | "stage" | "areasAtOpening">;

const MOST_NAMED = 5;
const named = (names: string[]) =>
  names.length > MOST_NAMED
    ? `${names.slice(0, MOST_NAMED).join("، ")} و${names.length - MOST_NAMED} غيرها`
    : names.join("، ");

/** القائمة كلها من جديد. ما هو له الآن لا ينتظر */
export async function chooseAreas(
  tx: Tx,
  actor: Actor,
  branch: Waiting,
  chosen: number[],
  meta: RequestMeta,
): Promise<void> {
  if (!can(actor, "prices.write")) throw forbidden("تحديد مناطق الفروع ليس من صلاحيتك");
  if (branch.stage !== "not_started" && chosen.length > 0) {
    throw invalidField("areasAtOpening", "بدأ هذا الفرع. انقل إليه المناطق من صفحة المناطق");
  }
  // فرعان ينتظران المنطقة نفسها: الثاني يرى اختيار الأول
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('opening_areas'))`);
  const wanted = [...new Set([...chosen, ...branch.areasAtOpening])];
  if (wanted.length === 0) return;
  const known = await tx
    .select({ id: areas.id, name: areas.name, branchId: areas.branchId, isActive: areas.isActive })
    .from(areas)
    .where(inArray(areas.id, wanted))
    .orderBy(asc(areas.id));
  const next = known.filter(({ id }) => chosen.includes(id));
  if (next.length !== new Set(chosen).size || next.some((area) => !area.isActive)) {
    throw invalidField("areasAtOpening", "منطقة منها غير موجودة أو متوقفة. حدّث الصفحة");
  }
  await assertNotAwaited(tx, branch.id, next);

  const ids = next.filter(({ branchId }) => branchId !== branch.id).map(({ id }) => id);
  const before = [...branch.areasAtOpening].sort((a, b) => a - b);
  if (ids.join() === before.join()) return;
  await tx.update(branches).set({ areasAtOpening: ids }).where(eq(branches.id, branch.id));
  const namesOf = (list: number[]) =>
    known.flatMap(({ id, name }) => (list.includes(id) ? [name] : [])).join("، ") || null;
  await writeAudit(tx, meta, {
    actor,
    action: "branch.updated",
    entity: { id: branch.id, label: branch.name },
    branchId: branch.id,
    before: { areasAtOpening: namesOf(before) },
    after: { areasAtOpening: namesOf(ids) },
  });
}

async function assertNotAwaited(
  tx: Tx,
  branchId: number,
  chosen: { id: number; name: string }[],
): Promise<void> {
  const others = await tx
    .select({ name: branches.name, ids: branches.areasAtOpening })
    .from(branches)
    .where(and(ne(branches.id, branchId), sql`cardinality(${branches.areasAtOpening}) > 0`));
  for (const { name, ids } of others) {
    const both = chosen.filter(({ id }) => ids.includes(id)).map((area) => area.name);
    if (both.length === 0) continue;
    const message = `تنتظر بداية ${name}: ${named(both)}`;
    throw new AppError(409, "area_awaited", message, { areasAtOpening: message });
  }
}

/** بدأ الفرع، فيوصل إليها من الآن. اختارها من يملك المناطق، فمن يبدأ الفرع لا يحتاج صلاحيتها */
export async function takeAreas(
  tx: Tx,
  actor: Actor,
  branch: Waiting,
  meta: RequestMeta,
): Promise<void> {
  if (branch.areasAtOpening.length === 0) return;
  const moved = await elevated(tx, async () => {
    const rows = await tx
      .select({ id: areas.id, name: areas.name, from: branchNameOf(areas.branchId) })
      .from(areas)
      .where(and(inArray(areas.id, branch.areasAtOpening), ne(areas.branchId, branch.id)))
      .orderBy(asc(areas.id))
      // قفل لا يوقف شحنة تُسجل إلى المنطقة الآن
      .for("no key update");
    const ids = rows.map(({ id }) => id);
    if (ids.length > 0) {
      await tx.update(areas).set({ branchId: branch.id }).where(inArray(areas.id, ids));
    }
    return rows;
  });
  await tx.update(branches).set({ areasAtOpening: [] }).where(eq(branches.id, branch.id));
  for (const { id, name, from } of moved) {
    await writeAudit(tx, meta, {
      actor,
      action: "area.updated",
      entity: { id, label: name },
      before: { branch: from },
      after: { branch: branch.name },
    });
  }
}
