import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { Actor } from "../lib/actor.ts";
import * as schema from "./schema/index.ts";

type Database = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

export class Db {
  readonly #pool: Pool;
  readonly #db: Database;

  constructor(url: string, poolSize = 5) {
    this.#pool = new Pool({ connectionString: url, max: poolSize });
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

  /** حساب المالك يتجاوز سياسات العزل كلها بصمت، لذلك لا يعمل السيرفر به */
  async assertLimitedAccount(): Promise<void> {
    const { rows } = await this.#pool.query<{ unsafe: boolean }>(`
      select r.rolsuper or r.rolbypassrls or exists (
        select 1 from pg_class c
        where c.relnamespace = 'public'::regnamespace and pg_has_role(r.oid, c.relowner, 'member')
      ) as unsafe
      from pg_roles r where r.rolname = current_user`);
    if (onlyRow(rows).unsafe) {
      throw new Error("DATABASE_URL must use the limited dahab_app account, not the owner");
    }
  }

  /** يفحص الاتصال أيضاً، فيفشل إذا كانت القاعدة لا ترد */
  async partitionMonthsLeft(): Promise<number> {
    const { rows } = await this.#pool.query<{ months: number }>(
      "select partition_months_left() as months",
    );
    return onlyRow(rows).months;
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

/** الصف الوحيد من إضافة أو عدّ. غيابه خطأ في الكود، فلا نكمل بقيمة ناقصة */
export function onlyRow<T>(rows: T[]): T {
  const [row] = rows;
  if (row === undefined) throw new Error("expected a row, got none");
  return row;
}

/**
 * ينفذ جزءاً من المعاملة بصلاحية النظام ثم يعيد نطاق المستخدم.
 * لأسرار الدخول والدفتر فقط، وبعد أن يفحص الكود حق المستخدم. الخطأ يلغي المعاملة كلها.
 */
export async function elevated<T>(tx: Tx, run: () => Promise<T>): Promise<T> {
  const { rows } = await tx.execute<{ scope: string }>(
    sql`select current_setting('app.scope') as scope`,
  );
  const setScope = (scope: string) =>
    tx.execute(sql`select set_config('app.scope', ${scope}, true)`);
  await setScope("system");
  const result = await run();
  await setScope(onlyRow(rows).scope);
  return result;
}
