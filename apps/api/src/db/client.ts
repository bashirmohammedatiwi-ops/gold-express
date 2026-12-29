import type { Currency } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { Actor } from "../lib/actor.ts";
import type { Member } from "../lib/member.ts";
import { RememberingClient } from "./remembering-client.ts";
import * as schema from "./schema/index.ts";

type Database = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

/** من يخاطب القاعدة. منها تقرأ سياسات العزل، وما غاب يصلها فارغاً */
interface Identity {
  scope: string;
  role?: string;
  userId?: string;
  regionId?: number | null;
  branchId?: number | null;
  merchantId?: number;
  memberId?: number;
  trackingToken?: string;
  currency?: Currency | undefined;
}

/** اتصال جديد يبدأ بلا خطط ولا وصف الجداول، فأول طلباته أبطأ أضعافاً. المكتبة تقفله بعد 10 ثوانٍ هدوء */
const KEEP_OPEN_MS = 10 * 60_000;

export class Db {
  readonly #pool: Pool;
  readonly #db: Database;

  constructor(url: string, poolSize = 5) {
    this.#pool = new Pool({
      connectionString: url,
      max: poolSize,
      idleTimeoutMillis: KEEP_OPEN_MS,
      Client: RememberingClient,
    });
    // اتصال ينقطع لا يجب أن يوقف السيرفر: المجمّع يفتح غيره، ومن كان يعمل عليه يفشل طلبه وحده.
    // المجمّع يسمع الخامل فقط ويعيد خطأه باسمه، والمأخوذ إذا انقطع بين استعلامين لا يسمعه أحد
    this.#pool.on("connect", (client) => {
      client.on("error", (error) => console.error("database connection failed", error));
    });
    this.#pool.on("error", () => undefined);
    this.#db = drizzle(this.#pool, { schema });
  }

  /** كل قراءة أو كتابة باسم مستخدم تمر من هنا، فتطبق القاعدة نطاقه عليها */
  asActor<T>(actor: Actor, run: (tx: Tx) => Promise<T>): Promise<T> {
    const { scope, role, id: userId, branchId, currency } = actor;
    const regionId = scope === "branch" ? actor.branchRegionId : actor.regionId;
    return this.#scoped({ scope, role, userId, regionId, branchId, currency }, run);
  }

  /** موظف عند تاجر. بلا دور في الشركة، فلا تفتح له القاعدة إلا ما يخص تاجره */
  asMember<T>({ id, merchantId, currency }: Member, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#scoped({ scope: "merchant", memberId: id, merchantId, currency }, run);
  }

  /** زبون فتح رابط شحنته. القاعدة تريه هذه الشحنة وحدها */
  asCustomer<T>(trackingToken: string, run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#scoped({ scope: "customer", trackingToken }, run);
  }

  /** للدخول والمهام الداخلية فقط، حيث لا يوجد مستخدم معروف بعد */
  asSystem<T>(run: (tx: Tx) => Promise<T>): Promise<T> {
    return this.#scoped({ scope: "system" }, run);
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

  /** متدرب يسلّم شحنة حقيقية، أو موظف يعمل يومه على بيانات وهمية: كلاهما لا يُصلح بعده */
  async assertTraining(isExpected: boolean): Promise<void> {
    const { rows } = await this.#pool.query<{ is_training: boolean }>(
      "select exists (select 1 from training_database) as is_training",
    );
    if (onlyRow(rows).is_training === isExpected) return;
    throw new Error(
      isExpected
        ? "TRAINING needs a database made by training:reset, and this is not one"
        : "this is the training database. Set TRAINING=true, or point DATABASE_URL at the real one",
    );
  }

  /** يفشل إذا كانت القاعدة لا ترد */
  async ping(): Promise<void> {
    await this.#pool.query("select 1");
  }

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
    { scope, role, userId, regionId, branchId, merchantId, memberId, trackingToken, ...rest }: Identity,
    run: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return this.#db.transaction(async (tx) => {
      await tx.execute(sql`select
        set_config('app.scope', ${scope}, true),
        set_config('app.role', ${role ?? ""}, true),
        set_config('app.user_id', ${userId ?? ""}, true),
        set_config('app.region_id', ${regionId?.toString() ?? ""}, true),
        set_config('app.branch_id', ${branchId?.toString() ?? ""}, true),
        set_config('app.merchant_id', ${merchantId?.toString() ?? ""}, true),
        set_config('app.member_id', ${memberId?.toString() ?? ""}, true),
        set_config('app.tracking_token', ${trackingToken ?? ""}, true),
        set_config('app.currency', ${rest.currency ?? "IQD"}, true)`);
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
    sql`with before as materialized (select current_setting('app.scope') as scope)
      select scope, set_config('app.scope', 'system', true) from before`,
  );
  const { scope } = onlyRow(rows);
  const result = await run();
  if (scope !== "system") await tx.execute(sql`select set_config('app.scope', ${scope}, true)`);
  return result;
}

/**
 * ينفذ جزءاً من المعاملة على مال عملة واحدة، ثم يعود إلى ما كان. ما يُقرأ ويُكتب داخله لها وحدها.
 * EVERY لسؤال «هل عليه مال؟» بأي عملة. لا يُجمع بها مبلغ ولا يُكتب، فالقاعدة ترفض سطراً بلا عملة.
 */
export async function inCurrency<T>(
  tx: Tx,
  currency: Currency | "EVERY",
  run: () => Promise<T>,
): Promise<T> {
  const { rows } = await tx.execute<{ currency: string }>(
    sql`with before as materialized (select app_currency() as currency)
      select currency, set_config('app.currency', ${currency}, true) from before`,
  );
  const { currency: before } = onlyRow(rows);
  const result = await run();
  if (before !== currency) {
    await tx.execute(sql`select set_config('app.currency', ${before}, true)`);
  }
  return result;
}
