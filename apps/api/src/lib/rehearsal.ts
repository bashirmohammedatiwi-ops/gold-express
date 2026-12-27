/** ينفّذ العمل في القاعدة فعلاً ثم يلغيه إذا لم يُرد حفظه، فالمعاينة تمر بالقواعد نفسها */
import type { Db, Tx } from "../db/client.ts";
import type { Actor } from "./actor.ts";

class Cancelled<T> extends Error {
  readonly result: T;
  constructor(result: T) {
    super("the rehearsal is over");
    this.result = result;
  }
}

export async function rehearse<T>(
  db: Db,
  actor: Actor,
  run: (tx: Tx) => Promise<{ keep: boolean; result: T }>,
): Promise<T> {
  try {
    return await db.asActor(actor, async (tx) => {
      const { keep, result } = await run(tx);
      if (!keep) throw new Cancelled(result);
      return result;
    });
  } catch (error) {
    if (error instanceof Cancelled) return error.result;
    throw error;
  }
}
