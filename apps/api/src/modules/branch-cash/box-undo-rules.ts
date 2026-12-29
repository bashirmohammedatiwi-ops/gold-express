/** من يتراجع عن جرد صندوق ومتى، وما يمنعه. تقرؤه القائمة والعملية نفسها */
import { type BoxCheck, can, UNDO_HOURS, UNDO_SECONDS } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { boxChecks, branchClosings, cases } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { qualified } from "../../lib/scope.ts";

/** ما يأخذه الطلب في الطريق، حتى لا يُرفض زر ما زال ظاهراً */
const GRACE_MS = 10_000;

export const UNDO_BLOCKERS = {
  later: "جُرد هذا الصندوق بعده. يُلغى آخر جرد وحده",
  day: "انتهى يوم الفرع بعد هذا الجرد، واليوم المنتهي لا يُفتح",
  case: "حُسم الفرق في قضيته، فلا يُلغى الجرد",
} as const;

const own = {
  id: qualified(boxChecks.id),
  ownerId: qualified(boxChecks.ownerId),
  branchId: qualified(boxChecks.branchId),
  closedAt: qualified(boxChecks.closedAt),
};
/** لاستعلام فيه جدول الجرد */
export const UNDO_BLOCKER = sql<keyof typeof UNDO_BLOCKERS | null>`case
  when exists (select 1 from ${boxChecks} later where later.owner_id = ${own.ownerId}
    and later.branch_id is not distinct from ${own.branchId}
    and later.id > ${own.id} and later.undone_at is null) then 'later'
  when exists (select 1 from ${branchClosings} where ${branchClosings.branchId} = ${own.branchId}
    and ${branchClosings.closedAt} > ${own.closedAt}) then 'day'
  when exists (select 1 from ${cases} where ${cases.boxCheckId} = ${own.id}
    and ${cases.stage} in ('decided', 'closed')) then 'case' end`;

/**
 * صاحب الصندوق يصحح ضغطته في ثوانٍ، وبعدها لا يمس جرده: لو استطاع لأخفى نقصه.
 * ومن يعتمد النقد في نطاقه يلغيه خلال يوم، بسبب، وليس عن صندوقه هو
 */
export function undoWay(
  actor: Actor,
  check: { ownerId: string; closedAt: Date | null; undoneAt: Date | null },
  { counterId, isInScope }: { counterId: string | undefined; isInScope: boolean },
): BoxCheck["undo"] {
  if (check.closedAt === null || check.undoneAt !== null) return null;
  const age = Date.now() - check.closedAt.getTime();
  if (check.ownerId === actor.id) {
    return counterId === actor.id && age < UNDO_SECONDS * 1000 + GRACE_MS ? "now" : null;
  }
  const mayReview = isInScope && can(actor, "cash.approve");
  return mayReview && age < UNDO_HOURS * 3_600_000 ? "reason" : null;
}
