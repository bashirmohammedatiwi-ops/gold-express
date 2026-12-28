/** يكتب أن شيئاً نجح أو فشل. القراءة والتنبيه في modules/watch */
import { sql } from "drizzle-orm";
import type { Db } from "../db/client.ts";
import { systemSigns } from "../db/schema/index.ts";

/** background حي، وtasks كلها تنجح. backup وrestore_test يكتبهما النسخ الاحتياطي من خارج السيرفر */
export type SignKey =
  "background" | "tasks" | "messages" | "messages_credit" | "backup" | "restore_test";

export class Signs {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  async ok(key: SignKey): Promise<void> {
    const values = { okAt: new Date(), failingSince: null };
    await this.#db.asSystem((tx) =>
      tx
        .insert(systemSigns)
        .values({ key, ...values })
        .onConflictDoUpdate({ target: systemSigns.key, set: values }),
    );
  }

  /** لا يغيّر وقت بداية فشل مستمر */
  async failed(key: SignKey): Promise<void> {
    await this.#db.asSystem((tx) =>
      tx
        .insert(systemSigns)
        .values({ key, failingSince: new Date() })
        .onConflictDoUpdate({
          target: systemSigns.key,
          set: { failingSince: sql`coalesce(${systemSigns.failingSince}, now())` },
        }),
    );
  }

  /** العلامة لا توقف العمل الذي تصفه: إذا تعذرت كتابتها ظهر سكوته بعد دقائق */
  note(key: SignKey, isOk: boolean): Promise<void> {
    return (isOk ? this.ok(key) : this.failed(key)).catch(() => undefined);
  }
}
