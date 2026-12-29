/**
 * التراجع عن جرد صندوق: قيد معاكس لفرقه، وقضيته تُغلق، والجرد يبقى محفوظاً ومعه من ألغاه ولماذا.
 * بعده يعود الصندوق كما كان قبل الجرد، وينتظر جرداً جديداً.
 */
import { type BoxCheck, boxCheckEntries, reversed } from "@dahab/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { boxChecks, cases } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { lockBox, postEntry } from "../../lib/ledger.ts";
import { inBranches } from "../../lib/scope.ts";
import { closeCase } from "../cases/case-file.ts";
import { counterOf, viewCheck } from "./box-checks.service.ts";
import { UNDO_BLOCKER, UNDO_BLOCKERS, undoWay } from "./box-undo-rules.ts";

export const undoCheck = (
  db: Db,
  actor: Actor,
  id: number,
  note: string | null,
  meta: RequestMeta,
): Promise<BoxCheck> =>
  db.asActor(actor, async (tx) => {
    const { row, blocker, isInScope } = await lockCheck(tx, actor, id);
    if (row.undoneAt) throw new AppError(409, "already_undone", "أُلغي هذا الجرد من قبل");
    if (row.closedAt === null) throw notFound("الجرد");
    const way = undoWay(actor, row, { counterId: await counterOf(tx, id), isInScope });
    if (way === null) {
      throw forbidden(
        row.ownerId === actor.id
          ? "فات وقت التراجع. اطلب من مديرك أن يلغيه"
          : "يلغيه خلال يوم من يعتمد النقد هنا",
      );
    }
    if (blocker) throw new AppError(409, `undo_${blocker}`, UNDO_BLOCKERS[blocker]);
    if (way === "reason" && !note) throw invalidField("note", "اكتب السبب");

    const reason = note ?? "صححه صاحبه بعد ضغطته مباشرة";
    const { branchId, ownerId: userId, expected, counted } = row;
    const box = { branchId, userId };
    for (const { lines } of boxCheckEntries(box, expected, counted)) {
      // نقد خرج بعد الجرد لا يُعاد، فلا يصير الصندوق تحت الصفر
      if ((await lockBox(tx, box)) < counted - expected) {
        throw new AppError(409, "undo_spent", "خرج نقد الزيادة من الصندوق بعد الجرد");
      }
      await postEntry(tx, {
        kind: "box_check_undone",
        lines: reversed(lines),
        at: new Date(),
        branchId,
        actor,
        documentId: id,
        note: reason,
      });
    }
    const [opened] = await elevated(tx, () =>
      tx
        .select({ id: cases.id, merchantId: cases.merchantId })
        .from(cases)
        .where(and(eq(cases.boxCheckId, id), isNull(cases.closedAt))),
    );
    if (opened) await closeCase(tx, opened, { outcome: "count_undone", actor, note: reason });
    await elevated(tx, () =>
      tx
        .update(boxChecks)
        .set({
          ...{ undoneAt: new Date(), undoneBy: actor.id },
          ...{ undoneByName: actor.fullName, undoneNote: reason },
        })
        .where(eq(boxChecks.id, id)),
    );
    await writeAudit(tx, meta, {
      actor,
      action: "cash.box_check_undone",
      entity: { id, label: row.ownerName },
      branchId,
      after: { counted, difference: counted - expected, note: reason },
    });
    return viewCheck(tx, actor, id);
  });

/** القضية ثم الصندوق ثم الجرد، كما يقفلها من يحسم الفرق ومن يجرد من جديد، فلا ينتظر أحدهما الآخر */
async function lockCheck(tx: Tx, actor: Actor, id: number) {
  const mine = eq(boxChecks.ownerId, actor.id);
  const here = inBranches(actor, boxChecks.branchId);
  const where = and(eq(boxChecks.id, id), here && or(here, mine));
  const [seen] = await tx.select().from(boxChecks).where(where);
  if (!seen) throw notFound("الجرد");
  return elevated(tx, async () => {
    await tx.select({ id: cases.id }).from(cases).where(eq(cases.boxCheckId, id)).for("update");
    await lockBox(tx, { branchId: seen.branchId, userId: seen.ownerId });
    const [inScope] = await tx
      .select({ id: boxChecks.id })
      .from(boxChecks)
      .where(and(eq(boxChecks.id, id), here));
    const found = await tx
      .select({ row: boxChecks, blocker: UNDO_BLOCKER })
      .from(boxChecks)
      .where(eq(boxChecks.id, id))
      .for("update");
    return { ...onlyRow(found), isInScope: inScope !== undefined };
  });
}
