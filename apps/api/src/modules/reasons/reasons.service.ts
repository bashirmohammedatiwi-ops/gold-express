/** أسباب عدم التسليم والتأجيل: ما يختار منه المندوب والموظف، ومن غيّرها */
import {
  type CourierReason,
  mayActAlone,
  REASON_ACTIONS,
  REASON_KINDS,
  type Reason,
  type reasonAddBody,
  type reasonChangeBody,
} from "@dahab/shared";
import { and, asc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { reasons } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";

type Row = typeof reasons.$inferSelect;

/** في السجل بالكلام الذي يراه من غيّره */
const describe = ({ label, isActive, action, waitHours, times }: Row) => ({
  السبب: label,
  يظهر: isActive ? "نعم" : "لا",
  "ما يحدث بعده": REASON_ACTIONS[action],
  "بعد كم ساعة": waitHours,
  "كم مرة": times,
});

/** ترتيبها ثابت: الرئيسية كما أُضيفت، وكل تفصيل بعد سببه */
export const reasonsIn = (tx: Tx): Promise<Reason[]> =>
  tx.select().from(reasons).orderBy(asc(reasons.kind), asc(reasons.id));

/** ما يراه المندوب: ما أُخفي سببه يختفي تفصيله معه */
export async function reasonsForCourier(tx: Tx): Promise<CourierReason[]> {
  const all = await reasonsIn(tx);
  const shown = new Set(all.filter((r) => r.isActive).map((r) => r.id));
  return all
    .filter((r) => r.isActive && (r.parentId === null || shown.has(r.parentId)))
    .map(({ id, kind, parentId, code, label }) => ({ id, kind, parentId, code, label }));
}

export class ReasonsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<Reason[]> {
    return this.#db.asActor(actor, reasonsIn);
  }

  add(actor: Actor, input: z.output<typeof reasonAddBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const row = onlyRow(
        await tx
          .insert(reasons)
          .values(await newReason(tx, input))
          .returning(),
      );
      await writeAudit(tx, meta, {
        ...{ actor, action: "reason.added", entity: { id: row.id, label: row.label } },
        after: { النوع: REASON_KINDS[row.kind], ...describe(row) },
      });
      return { id: row.id };
    });
  }

  change(
    actor: Actor,
    id: number,
    input: z.output<typeof reasonChangeBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      // من يخفي سبباً ينتظر من يخفي غيره، فلا يختفي آخر سببين معاً
      const all = await tx.select().from(reasons).orderBy(asc(reasons.id)).for("no key update");
      const before = all.find((row) => row.id === id);
      if (!before) throw notFound("السبب");
      if (input.action !== "none" && (before.parentId !== null || !mayActAlone(before.code))) {
        throw invalidField("action", "لا عمل تلقائي بعد هذا السبب");
      }
      const isLast = !all.some(
        (r) => r.id !== id && r.kind === before.kind && r.parentId === null && r.isActive,
      );
      if (before.kind === "failure" && before.parentId === null && !input.isActive && isLast) {
        throw new AppError(409, "last_reason", "أبقِ سبباً واحداً على الأقل ليختار منه المندوب");
      }
      const after = { ...before, ...input };
      const changed = changes(describe(before), describe(after));
      if (!changed) return;
      await tx.update(reasons).set(input).where(eq(reasons.id, id));
      await writeAudit(tx, meta, {
        ...{ actor, action: "reason.updated", entity: { id, label: before.label } },
        ...changed,
      });
    });
  }
}

/** التفصيل يأخذ نوع سببه ومعناه. ولا تفصيل تحت تفصيل */
async function newReason(tx: Tx, input: z.output<typeof reasonAddBody>) {
  const { label } = input;
  if (input.under === "postpone") return { kind: "postpone" as const, label };
  if (input.under === "failure") return { kind: "failure" as const, label, code: input.code };
  const [parent] = await tx
    .select()
    .from(reasons)
    .where(and(eq(reasons.id, input.parentId), isNull(reasons.parentId)));
  if (!parent) throw notFound("السبب");
  return { kind: parent.kind, parentId: parent.id, code: parent.code, label };
}
