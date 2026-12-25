/** حساب التاجر الآن: أين كل دينار له، وما يمكن دفعه */
import type { Due, dueListQuery, MerchantBalance, Payable, payableQuery } from "@dahab/shared";
import { and, desc, eq, ilike, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchantDues, merchants, payouts, shipments } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import { notFound } from "../../lib/errors.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { escapeLike, IS_OPEN, inBranches } from "../../lib/scope.ts";
import { branchName } from "../organization/branches.service.ts";
import { IS_READY, PAYOUT_IS_OPEN, UNPAID } from "./dues.ts";
import { duesWhere } from "./payout-view.ts";

const sumWhere = (condition: SQL | undefined) =>
  sql<number>`coalesce(sum(${merchantDues.amount}) filter (where ${condition}), 0)`.mapWith(Number);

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
      const sums = onlyRow(
        await tx
          .select({
            waiting: sumWhere(isNull(merchantDues.cashAt)),
            reserved: sumWhere(isNotNull(merchantDues.payoutId)),
            ready: sumWhere(IS_READY),
          })
          .from(merchantDues)
          .where(and(eq(merchantDues.merchantId, merchantId), UNPAID)),
      );
      const open = onlyRow(
        await tx
          .select({
            expected:
              sql<number>`coalesce(sum(${shipments.codAmount} - coalesce(${shipments.fee}, 0)), 0)`.mapWith(
                Number,
              ),
          })
          .from(shipments)
          .where(
            and(eq(shipments.merchantId, merchantId), IS_OPEN, eq(shipments.direction, "forward")),
          ),
      );
      // المنتظر مجموع نقد لم يُعدّ، فلا يراه من يعدّ
      const hidden = countsCash(actor);
      const { waiting, reserved, ready } = sums;
      return {
        due: hidden ? null : waiting + reserved + ready,
        waiting: hidden ? null : waiting,
        reserved,
        available: Math.max(0, ready),
        owes: Math.max(0, -ready),
        expected: open.expected,
        openPayoutId: (await openPayoutOf(tx, merchantId)) ?? null,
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
      const places = {
        waiting: and(UNPAID, isNull(merchantDues.cashAt)),
        available: IS_READY,
        reserved: and(UNPAID, isNotNull(merchantDues.payoutId)),
        paid: isNotNull(merchantDues.paidAt),
      };
      const rows = await duesWhere(
        tx,
        actor,
        and(
          eq(merchantDues.merchantId, merchantId),
          isNull(merchantDues.voidAt),
          place && places[place],
        ),
        { limit: size + 1, before: cursor },
      );
      return pageOf(rows, ({ id }) => id, size);
    });
  }

  /** من يستطيع المحاسب أن يدفع له الآن */
  payable(actor: Actor, { branchId, q }: z.output<typeof payableQuery>): Promise<Payable[]> {
    return this.#db.asActor(actor, async (tx) => {
      await branchName(tx, branchId);
      const ready = sumWhere(IS_READY);
      const rows = await tx
        .select({
          merchantId: merchants.id,
          merchantName: merchants.name,
          available: ready,
          shipments: sql<number>`count(*) filter (where ${IS_READY})::int`,
          openPayoutId: sql<number | null>`(select ${payouts.id} from ${payouts}
            where ${payouts.merchantId} = ${merchants.id}
              and ${PAYOUT_IS_OPEN})`,
        })
        .from(merchants)
        .innerJoin(merchantDues, eq(merchantDues.merchantId, merchants.id))
        .where(
          and(
            eq(merchants.branchId, branchId),
            UNPAID,
            q ? ilike(merchants.name, `%${escapeLike(q)}%`) : undefined,
          ),
        )
        .groupBy(merchants.id)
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
