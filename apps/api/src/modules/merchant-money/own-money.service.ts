/** مال التاجر من تطبيقه: رصيده وكشوفه، وطلبه وإلغاؤه وتأكيده */
import type {
  OwnDueList,
  OwnMoney,
  OwnPayout,
  OwnPayoutList,
  ownDueListQuery,
  ownPayoutBody,
  ownPayoutListQuery,
  PayoutOffer,
} from "@dahab/shared";
import { and, eq, lt } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import { branches, merchantDues, merchants, payouts } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { forbidden, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { PAGE, pageOf } from "../../lib/page.ts";
import { workplaceOf } from "../../lib/workplace.ts";
import { stillCan } from "../merchant-team/places.ts";
import { expectedOf, IN_PLACE, IS_SHOWN, payeeNameOf, sumsOf } from "../payouts/balances.ts";
import { lockMerchantMoney, PAYOUT_IS_OPEN, pick, readyOf, release } from "../payouts/dues.ts";
import { earlyOf } from "../payouts/early-dues.ts";
import { openPayout, replyTime } from "../payouts/open-payout.ts";
import { assertMayAsk, destinationOf } from "../payouts/payout-destination.ts";
import type { PayoutRow } from "../payouts/payout-rules.ts";
import { end, save } from "../payouts/payout-store.ts";
import { mayCancel, mayConfirm, readOwnDues, readOwnPayouts } from "./own-payout-view.ts";

export class OwnMoneyService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(member: Member): Promise<OwnMoney> {
    const { merchantId, branchId } = member;
    return this.#db.asMember(member, async (tx) => {
      const [open] = await readOwnPayouts(tx, member, PAYOUT_IS_OPEN, 1);
      const place = await workplaceOf(tx, branchId);
      // حساب التاجر كله، ولو كانت شحناته خارج ما يراه هذا الموظف
      const { sums, expected, branchName, early } = await elevated(tx, async () => ({
        sums: await sumsOf(tx, merchantId),
        expected: await expectedOf(tx, merchantId),
        early: await earlyOf(tx, merchantId),
        branchName: onlyRow(
          await tx.select({ name: branches.name }).from(branches).where(eq(branches.id, branchId)),
        ).name,
      }));
      const { ready, ...rest } = sums;
      return {
        ...rest,
        available: Math.max(0, ready),
        owes: Math.max(0, -ready),
        due: rest.waiting + rest.held + rest.reserved + ready,
        expected,
        branchName,
        minimum: place.rules.payoutMinimum,
        replyBy: replyTime(place).toISOString(),
        open: open ?? null,
        destination: await destinationOf(tx, merchantId),
        early,
        payeeName: await payeeNameOf(tx, merchantId),
      };
    });
  }

  dues(
    member: Member,
    { place, kind, payoutId, cursor }: z.output<typeof ownDueListQuery>,
    size = PAGE,
  ): Promise<OwnDueList> {
    const where = and(
      IS_SHOWN,
      place && IN_PLACE[place],
      kind && eq(merchantDues.kind, kind),
      payoutId === undefined ? undefined : eq(merchantDues.payoutId, payoutId),
    );
    return this.#db.asMember(member, async (tx) =>
      pageOf(
        await readOwnDues(tx, member, where, { limit: size + 1, before: cursor }),
        ({ id }) => id,
        size,
      ),
    );
  }

  payouts(
    member: Member,
    { cursor }: z.output<typeof ownPayoutListQuery>,
    size = PAGE,
  ): Promise<OwnPayoutList> {
    const before = cursor === undefined ? undefined : lt(payouts.id, cursor);
    return this.#db.asMember(member, async (tx) =>
      pageOf(await readOwnPayouts(tx, member, before, size + 1), ({ id }) => id, size),
    );
  }

  payout(member: Member, id: number): Promise<OwnPayout> {
    return this.#db.asMember(member, (tx) => find(tx, member, id));
  }

  /** ما سيصله فعلاً: حق الشحنة لا يُقسم، فالمجموع قد يقل عما كتبه */
  offer({ merchantId, ...member }: Member, amount: number): Promise<PayoutOffer> {
    return this.#db.asMember({ merchantId, ...member }, async (tx) => {
      const { ids, total, smallest } = pick(await readyOf(tx, merchantId), amount);
      return { amount: Math.max(0, total), lineCount: total > 0 ? ids.length : 0, smallest };
    });
  }

  ask(
    member: Member,
    { requestId, ...wanted }: z.output<typeof ownPayoutBody>,
    meta: RequestMeta,
  ): Promise<OwnPayout> {
    return this.#db.asMember(member, async (tx) => {
      await lockMerchantMoney(tx, member.merchantId);
      // ربما أُوقف وطلبه في الطريق
      if (!(await stillCan(tx, member.id, "money.use"))) throw forbidden("ليست لديك صلاحية");
      const [sent] = await readOwnPayouts(tx, member, eq(payouts.requestId, requestId), 1);
      if (sent) return sent;
      await assertMayAsk(tx, member, wanted.method);
      const merchant = onlyRow(
        await tx.select().from(merchants).where(eq(merchants.id, member.merchantId)),
      );
      const row = await openPayout(tx, merchant, wanted, {
        status: "requested",
        requestId,
        askedByMember: member.id,
        preparedByName: member.fullName,
      });
      await log(tx, meta, member, row, "payout.requested");
      return find(tx, member, row.id);
    });
  }

  cancel(member: Member, id: number, meta: RequestMeta): Promise<OwnPayout> {
    return this.#change(member, id, async (tx, row) => {
      if (!mayCancel(member, row)) throw forbidden("وافقنا عليه أو انتهى، فلا يُلغى من هنا");
      await release(tx, id);
      const note = `ألغاه ${member.fullName}`;
      await end(tx, id, { status: "cancelled", note });
      await log(tx, meta, member, row, "payout.cancelled");
    });
  }

  confirm(member: Member, id: number, meta: RequestMeta): Promise<OwnPayout> {
    return this.#change(member, id, async (tx, row) => {
      if (!mayConfirm(member, row)) throw forbidden("هذا الطلب لا ينتظر تأكيدك");
      // مهلة ردنا تبدأ من تأكيده
      const replyBy = replyTime(await workplaceOf(tx, row.branchId));
      await save(tx, id, { ownerBy: null, confirmedByMember: member.id, dueAt: replyBy });
      await log(tx, meta, member, row, "payout.confirmed");
    });
  }

  #change(
    member: Member,
    id: number,
    run: (tx: Tx, row: PayoutRow) => Promise<void>,
  ): Promise<OwnPayout> {
    return this.#db.asMember(member, async (tx) => {
      await lockMerchantMoney(tx, member.merchantId);
      const [row] = await tx
        .select()
        .from(payouts)
        .where(and(eq(payouts.id, id), eq(payouts.merchantId, member.merchantId)));
      if (!row) throw notFound("الكشف");
      await run(tx, row);
      return find(tx, member, id);
    });
  }
}

async function find(tx: Tx, member: Member, id: number): Promise<OwnPayout> {
  const [found] = await readOwnPayouts(tx, member, eq(payouts.id, id), 1);
  if (!found) throw notFound("الكشف");
  return found;
}

/** يظهر في سجل فريقه، وعند فرع محاسبته */
const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  row: PayoutRow,
  action: "payout.requested" | "payout.cancelled" | "payout.confirmed",
) =>
  writeAudit(tx, meta, {
    actor: null,
    member,
    merchantId: member.merchantId,
    branchId: row.branchId,
    action,
    entity: { id: row.id, label: row.merchantName },
    after: { amount: row.amount },
  });
