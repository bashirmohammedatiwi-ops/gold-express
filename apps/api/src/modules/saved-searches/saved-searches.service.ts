/** البحوث المحفوظة: كل موظف يرى ما حفظه هو وحده */
import { MOST_SAVED_SEARCHES, type SavedSearch, type savedSearchBody } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db } from "../../db/client.ts";
import { savedSearches } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, notFound } from "../../lib/errors.ts";

const COLUMNS = {
  id: savedSearches.id,
  name: savedSearches.name,
  filters: savedSearches.filters,
};
const ofActor = (actor: Actor) => eq(savedSearches.userId, actor.id);

export class SavedSearchesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(actor: Actor): Promise<SavedSearch[]> {
    return this.#db.asActor(actor, (tx) =>
      tx.select(COLUMNS).from(savedSearches).where(ofActor(actor)).orderBy(asc(savedSearches.id)),
    );
  }

  /** الاسم نفسه مرة ثانية يحدّث ما حُفظ به */
  save(
    actor: Actor,
    { name, filters }: z.output<typeof savedSearchBody>,
    meta: RequestMeta,
  ): Promise<SavedSearch> {
    return this.#db.asActor(actor, async (tx) => {
      const [saved] = await tx
        .insert(savedSearches)
        .values({ userId: actor.id, name, filters })
        .onConflictDoUpdate({
          target: [savedSearches.userId, savedSearches.name],
          set: { filters },
        })
        .returning(COLUMNS);
      if (!saved) throw new Error("saved search was not written");
      if ((await tx.$count(savedSearches, ofActor(actor))) > MOST_SAVED_SEARCHES) {
        throw new AppError(
          409,
          "too_many_searches",
          `تحفظ ${MOST_SAVED_SEARCHES} بحثاً على الأكثر. احذف واحداً لا تستعمله ثم احفظ هذا`,
        );
      }
      await writeAudit(tx, meta, {
        ...{ actor, action: "search.saved", branchId: actor.branchId },
        entity: { id: saved.id, label: name },
      });
      return saved;
    });
  }

  remove(actor: Actor, id: number, meta: RequestMeta): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [removed] = await tx
        .delete(savedSearches)
        .where(and(eq(savedSearches.id, id), ofActor(actor)))
        .returning({ name: savedSearches.name });
      if (!removed) throw notFound("البحث المحفوظ");
      await writeAudit(tx, meta, {
        ...{ actor, action: "search.removed", branchId: actor.branchId },
        entity: { id, label: removed.name },
      });
    });
  }
}
