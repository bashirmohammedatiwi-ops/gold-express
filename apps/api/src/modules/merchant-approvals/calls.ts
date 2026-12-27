/** الاتصال بالتاجر على رقم عقده: من يتصل، وماذا لو لم يرد */
import { asc, eq, type SQL, sql } from "drizzle-orm";
import { elevated, type Tx } from "../../db/client.ts";
import type { merchantActivations, payeeRequests } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { forbidden } from "../../lib/errors.ts";

type Waiting = typeof merchantActivations | typeof payeeRequests;

/** الفرع يعرف التاجر ويعمل معه، فمن يتأكد منه موظف في الإدارة العامة */
export function assertOffice({ scope }: Actor): void {
  if (scope !== "company") throw forbidden("تتصل به الإدارة العامة وتقرر");
}

/** لم يرد: يبقى طلبه، ويُتصل به بعد غيره */
export const countTry = (tx: Tx, table: Waiting, id: number): Promise<unknown> =>
  elevated(tx, () =>
    tx
      .update(table)
      .set({ tries: sql`${table.tries} + 1`, triedAt: new Date() })
      .where(eq(table.id, id)),
  );

export const untriedFirst = (table: Waiting): SQL[] => [
  sql`${table.triedAt} nulls first`,
  asc(table.id),
];

export const triesOf = ({ tries, triedAt }: { tries: number; triedAt: Date | null }) => ({
  tries,
  triedAt: triedAt?.toISOString() ?? null,
});
