/** حساب التاجر الآن: أين كل دينار له، وما يمكن دفعه */
import type {
  Due,
  DuePlace,
  dueListQuery,
  MerchantBalance,
  Payable,
  payableQuery,
} from "@dahab/shared";
import { and, desc, eq, ilike, isNotNull, isNull, not, or, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { earlyDues, merchantDues, merchants, payouts, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { escapeLike, IS_OPEN, inBranches } from "../../lib/scope.ts";
import { branchName } from "../organization/branches.service.ts";
import {
  IS_EARLY,
  IS_HELD,
  IS_PAYABLE,
  isInAccount,
  PAYOUT_IS_OPEN,
  payeeOf,
  UNPAID,
  WITH_EARLY,
} from "./dues.ts";
import { duesWhere } from "./payout-view.ts";

/** سُلّمت ولم يصل نقدها، ولا تُدفع قبله */
const IS_WAITING = and(
  isNull(merchantDues.cashAt),
  isNull(merchantDues.payoutId),
  not(IS_EARLY),
  not(IS_HELD),
);

/** ما دُفع ثم صُحح يبقى ظاهراً، ومعه خصمه */
export const IS_SHOWN = or(isNull(merchantDues.voidAt), isNotNull(merchantDues.paidAt));
export const IN_PLACE: Record<DuePlace, SQL | undefined> = {
  waiting: and(UNPAID, IS_WAITING),
  held: and(UNPAID, IS_HELD),
  available: and(UNPAID, IS_PAYABLE),
  reserved: and(UNPAID, isNotNull(merchantDues.payoutId)),
  paid: isNotNull(merchantDues.paidAt),
};

const sumWhere = (condition: SQL | undefined) =>
  sql<number>`coalesce(sum(${merchantDues.amount}) filter (where ${condition}), 0)`.mapWith(Number);

/** كل ما لم يُدفع له في خاناته. ready سالب إذا زاد ما عليه على الجاهز */
export async function sumsOf(tx: Tx, merchantId: number) {
  return onlyRow(
    await tx
      .select({
        waiting: sumWhere(IS_WAITING),
        held: sumWhere(IS_HELD),
        reserved: sumWhere(isNotNull(merchantDues.payoutId)),
        ready: sumWhere(IS_PAYABLE),
      })
      .from(merchantDues)
      .leftJoin(earlyDues, WITH_EARLY)
      .where(and(isInAccount(merchantId), UNPAID)),
  );
}

/** صافي ما لم يُسلَّم بعد */
export async function expectedOf(tx: Tx, merchantId: number): Promise<number> {
  const net = sql<number>`coalesce(sum(${shipments.codAmount} - coalesce(${shipments.fee}, 0)), 0)`;
  const { expected } = onlyRow(
    await tx
      .select({ expected: net.mapWith(Number) })
      .from(shipments)
      .where(
        and(
          or(
            eq(shipments.merchantId, merchantId),
            sql`${shipments.merchantId} in (select id from merchants where payee_id = ${merchantId})`,
          ),
          IS_OPEN,
          eq(shipments.direction, "forward"),
        ),
      ),
  );
  return expected;
}

/** لقائمة طويلة تُقرأ صفحة صفحة: بلا شريك يكفي فهرس التاجر وحده، وهو بترتيبها */
export async function accountOf(tx: Tx, merchantId: number): Promise<SQL | undefined> {
  const [other] = await elevated(tx, () =>
    tx
      .select({ id: merchants.id })
      .from(merchants)
      .where(eq(merchants.payeeId, merchantId))
      .limit(1),
  );
  return other ? isInAccount(merchantId) : eq(merchantDues.merchantId, merchantId);
}

/** من يستلم مال هذا التاجر عنه. null يستلمه هو */
export async function payeeNameOf(tx: Tx, merchantId: number): Promise<string | null> {
  const [payee] = await elevated(tx, () =>
    tx
      .select({ name: merchants.name })
      .from(merchants)
      .where(eq(merchants.id, payeeOf(merchantId))),
  );
  return payee?.name ?? null;
}

/** حساب التاجر في فرع محاسبته. فرع متجره الآخر لا يراه */
async function assertAccountsHere(tx: Tx, actor: Actor, merchantId: number): Promise<void> {
  const [row] = await tx
    .select({ id: merchants.id })
    .from(merchants)
    .where(and(eq(merchants.id, merchantId), inBranches(actor, merchants.branchId)));
  if (!row) throw notFound("حساب التاجر");
}

export class BalancesService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(actor: Actor, merchantId: number): Promise<MerchantBalance> {
    return this.#db.asActor(actor, async (tx) => {
      await assertAccountsHere(tx, actor, merchantId);
      const { waiting, held, reserved, ready } = await sumsOf(tx, merchantId);
      // المنتظر مجموع نقد لم يُعدّ، فلا يراه من يعدّ
      const hidden = countsCash(actor);
      return {
        due: hidden ? null : waiting + held + reserved + ready,
        waiting: hidden ? null : waiting,
        held: hidden ? null : held,
        reserved,
        available: Math.max(0, ready),
        owes: Math.max(0, -ready),
        expected: await expectedOf(tx, merchantId),
        openPayoutId: (await openPayoutOf(tx, merchantId)) ?? null,
        payeeName: await payeeNameOf(tx, merchantId),
      };
    });
  }

  dues(
    actor: Actor,
    merchantId: number,
    { place, cursor }: z.output<typeof dueListQuery>,
    size = PAGE,
  ): Promise<{ items: Due[]; nextCursor: number | null }> {
    return this.#db.asActor(actor, async (tx) => {
      await assertAccountsHere(tx, actor, merchantId);
      const rows = await duesWhere(
        tx,
        countsCash(actor),
        and(await accountOf(tx, merchantId), IS_SHOWN, place && IN_PLACE[place]),
        { limit: size + 1, before: cursor },
      );
      return pageOf(rows, ({ id }) => id, size);
    });
  }

  /** من يستطيع المحاسب أن يدفع له الآن */
  payable(actor: Actor, { branchId, q }: z.output<typeof payableQuery>): Promise<Payable[]> {
    return this.#db.asActor(actor, async (tx) => {
      await branchName(tx, branchId);
      const ready = sumWhere(IS_PAYABLE);
      // حساب من يستلم عنه شريكه في فرع الشريك نفسه
      const payee = alias(merchants, "payee");
      const rows = await tx
        .select({
          merchantId: payee.id,
          merchantName: payee.name,
          available: ready,
          shipments: sql<number>`count(*) filter (where ${IS_PAYABLE})::int`,
          openPayoutId: sql<number | null>`(select ${payouts.id} from ${payouts}
            where ${payouts.merchantId} = ${payee.id}
              and ${PAYOUT_IS_OPEN})`,
        })
        .from(merchants)
        .innerJoin(merchantDues, eq(merchantDues.merchantId, merchants.id))
        .innerJoin(
          payee,
          sql`${payee.id} = coalesce(${merchantDues.payeeId}, ${merchantDues.merchantId})`,
        )
        .leftJoin(earlyDues, and(WITH_EARLY, eq(earlyDues.branchId, branchId)))
        .where(
          and(
            eq(merchants.branchId, branchId),
            UNPAID,
            q ? ilike(payee.name, `%${escapeLike(q)}%`) : undefined,
          ),
        )
        .groupBy(payee.id)
        .having(sql`${ready} > 0`)
        .orderBy(desc(ready))
        .limit(MOST_PAYABLE);
      return rows;
    });
  }
}

/** ما يُعرض من التجار مرة واحدة. الباقي بالبحث */
const MOST_PAYABLE = 200;

async function openPayoutOf(tx: Tx, merchantId: number): Promise<number | undefined> {
  const [open] = await tx
    .select({ id: payouts.id })
    .from(payouts)
    .where(and(eq(payouts.merchantId, merchantId), PAYOUT_IS_OPEN));
  return open?.id;
}
