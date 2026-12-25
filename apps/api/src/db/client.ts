import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { Actor } from "../lib/actor.ts";
import * as schema from "./schema.ts";

type Database = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class Db {
  readonly #pool: Pool;
  readonly #db: Database;

  constructor(url: string) {
    this.#pool = new Pool({ connectionString: url, max: 20 });
    // اتصال خامل ينقطع لا يجب أن يوقف السيرفر، فالمجمّع يفتح غيره
    this.#pool.on("error", (error) => console.error("idle database connection failed", error));
    this.#db = drizzle(this.#pool, { schema });
  }

  /** كل قراءة أو كتابة باسم مستخدم تمر من هنا، فتطبق القاعدة نطاقه عليها */
  asActor<T>(actor: Actor, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#scoped(
      actor.scope,
      actor.role,
      actor.id,
      actor.scope === "branch" ? actor.branchRegionId : actor.regionId,
      actor.branchId,
      run,
    );
  }

  /** للدخول والمهام الداخلية فقط، حيث لا يوجد مستخدم معروف بعد */
  asSystem<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#scoped("system", "", null, null, null, run);
  }

  async ping(): Promise<void> {
    await this.#pool.query("select 1");
  }

  close(): Promise<void> {
    return this.#pool.end();
  }

  #scoped<T>(
    scope: string,
    role: string,
    userId: string | null,
    regionId: number | null,
    branchId: number | null,
    run: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return this.#db.transaction(async (tx) => {
      await tx.execute(sql`select
        set_config('app.scope', ${scope}, true),
        set_config('app.role', ${role}, true),
        set_config('app.user_id', ${userId ?? ""}, true),
        set_config('app.region_id', ${regionId?.toString() ?? ""}, true),
        set_config('app.branch_id', ${branchId?.toString() ?? ""}, true)`);
      return run(tx);
    });
  }
}
