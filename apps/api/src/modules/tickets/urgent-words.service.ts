/** كلمات إذا كُتبت في تذكرة صارت طارئة. تحددها الإدارة للشركة كلها */
import { notInArray } from "drizzle-orm";
import type { Db } from "../../db/client.ts";
import { urgentWords } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden } from "../../lib/errors.ts";

export class UrgentWordsService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<string[]> {
    return this.#db.asActor(actor, async (tx) =>
      (await tx.select().from(urgentWords).orderBy(urgentWords.word)).map(({ word }) => word),
    );
  }

  replace(actor: Actor, words: string[], meta: RequestMeta): Promise<void> {
    if (actor.scope !== "company") throw forbidden("تحددها الإدارة العامة");
    return this.#db.asActor(actor, async (tx) => {
      const before = await tx.select().from(urgentWords).orderBy(urgentWords.word);
      await tx
        .delete(urgentWords)
        .where(words.length > 0 ? notInArray(urgentWords.word, words) : undefined);
      if (words.length > 0) {
        await tx
          .insert(urgentWords)
          .values(words.map((word) => ({ word })))
          .onConflictDoNothing();
      }
      await writeAudit(tx, meta, {
        actor,
        action: "urgent_words.updated",
        before: { words: before.map(({ word }) => word).join("، ") },
        after: { words: words.join("، ") },
      });
    });
  }
}
