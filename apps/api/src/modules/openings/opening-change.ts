/** كل خطوة قبل الموافقة: تُقفل الدفعة، وتُكتب الخطوة وسطرها في السجل، ويعود حالها كما يراه من نفّذها */
import type { Opening } from "@dahab/shared";
import { type Db, elevated, type Tx } from "../../db/client.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { type AuditEvent, writeAudit } from "../../lib/audit.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import { labelOf, lockDraft } from "./opening-store.ts";
import { viewOpening } from "./openings.service.ts";

interface Change {
  actor: Actor;
  id: number;
  meta: RequestMeta;
  /** ما يُقفل قبل الدفعة نفسها */
  before?: (tx: Tx) => Promise<unknown>;
}

export function changeOpening(
  db: Db,
  { actor, id, meta, before }: Change,
  /** يعمل بصلاحية النظام، فيفحص حق صاحبه أولاً */
  run: (tx: Tx, row: OpeningRecord) => Promise<Pick<AuditEvent, "action" | "after">>,
): Promise<Opening> {
  return db.asActor(actor, async (tx) => {
    await before?.(tx);
    const row = await lockDraft(tx, actor, id);
    const event = await elevated(tx, () => run(tx, row));
    const entity = await labelOf(tx, row);
    await writeAudit(tx, meta, { actor, entity, branchId: row.branchId, ...event });
    return viewOpening(tx, actor, id);
  });
}
