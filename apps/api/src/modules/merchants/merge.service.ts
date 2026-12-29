/**
 * ضم حساب مكرر إلى حساب التاجر الباقي. لا قيد يُكتب ولا سطر يُنقل: المكرر يبقى بشحناته وكشوفه، ويُغلق
 * أمام شحنة جديدة، وما لم يُدفع له يخرج في دفعات الباقي كما يخرج مال التاجر لشريكه (payee_id).
 */
import { can, type MergePreview, type mergeBody } from "@dahab/shared";
import { and, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  advances,
  agreements,
  carriers,
  merchantDues,
  merchantKeys,
  merchantMembers,
  merchants,
  partners,
  payouts,
  shipments,
  stores,
} from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { writeAudit } from "../../lib/audit.ts";
import { AppError, forbidden, notFound } from "../../lib/errors.ts";
import { countsCash } from "../../lib/hidden-cash.ts";
import { branchNameOf, IS_OPEN } from "../../lib/scope.ts";
import { pauseEarlyPay } from "../early-pay/pause.ts";
import {
  isOneOf,
  lockMerchantMoney,
  membersOf,
  PAYOUT_IS_OPEN,
  recountOpenPayout,
  sumOf,
  UNPAID,
} from "../payouts/dues.ts";

type Row = typeof merchants.$inferSelect;
type Store = typeof stores.$inferSelect;
type Place = Pick<Store, "name" | "branchId" | "address" | "pickupCourierId">;

export class MergeService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  preview(actor: Actor, intoId: number, fromId: number): Promise<MergePreview> {
    assertCompany(actor);
    return this.#db.asActor(actor, (tx) =>
      elevated(tx, async () => {
        const { into, from } = await pairOf(tx, intoId, fromId);
        const isHis = eq(shipments.merchantId, fromId);
        const seesMoney = can(actor, "money.read") && !countsCash(actor);
        const unpaid = and(isOneOf(merchantDues.merchantId, await membersOf(tx, fromId)), UNPAID);
        return {
          from: {
            ...{ id: from.id, name: from.name, phone: from.phone },
            branchName: onlyRow(
              await tx
                .select({ name: branchNameOf(merchants.branchId) })
                .from(merchants)
                .where(eq(merchants.id, fromId)),
            ).name,
          },
          stores: (await placesToOpen(tx, into, from)).map(({ name }) => name),
          open: await tx.$count(shipments, and(isHis, IS_OPEN)),
          unpaid: seesMoney && unpaid ? (await sumOf(tx, unpaid)).total : null,
          hasKey: await hasKey(tx, fromId),
          hasOwnPrices: from.priceListId !== into.priceListId || (await hasAgreement(tx, fromId)),
          blocked: await blockOf(tx, into, from),
        };
      }),
    );
  }

  merge(
    actor: Actor,
    intoId: number,
    { fromId, reason }: z.output<typeof mergeBody>,
    meta: RequestMeta,
  ): Promise<void> {
    assertCompany(actor);
    return this.#db.asActor(actor, async (tx) => {
      // الأصغر أولاً دائماً، فلا ينتظر ضمّان متعاكسان أحدهما الآخر
      for (const id of [intoId, fromId].sort((a, b) => a - b)) await lockMerchantMoney(tx, id);
      await elevated(tx, async () => {
        const { into, from } = await pairOf(tx, intoId, fromId, { isLocked: true });
        const blocked = await blockOf(tx, into, from);
        if (blocked) throw new AppError(409, "cannot_merge", blocked);
        const opened = await placesToOpen(tx, into, from);
        await pauseEarlyPay(tx, fromId, "merchant_stopped");
        await handOverMoney(tx, into, from);
        if (opened.length > 0) {
          await tx.insert(stores).values(opened.map((place) => ({ ...place, merchantId: intoId })));
        }
        if (into.pickupCourierId === null && from.pickupCourierId !== null) {
          await tx
            .update(merchants)
            .set({ pickupCourierId: from.pickupCourierId })
            .where(eq(merchants.id, intoId));
        }
        await writeAudit(tx, meta, {
          ...{ actor, action: "merchant.merged", branchId: into.branchId },
          entity: { id: fromId, label: from.name },
          after: {
            into: into.name,
            phone: from.phone,
            note: reason,
            stores: opened.map(({ name }) => name).join("، ") || null,
          },
        });
      });
      // ما على المكرر يُخصم من دفعة الباقي المفتوحة قبل أن يخرج نقدها
      await recountOpenPayout(tx, intoId);
    });
  }
}

/** المال يتبدل مستلمه، فلا يقرره من في الفرع */
function assertCompany({ scope }: Actor): void {
  if (scope !== "company") throw forbidden("ضم حسابين تقرره الإدارة العامة");
}

async function pairOf(tx: Tx, intoId: number, fromId: number, { isLocked = false } = {}) {
  const both = tx
    .select()
    .from(merchants)
    .where(inArray(merchants.id, [intoId, fromId]))
    .orderBy(merchants.id);
  const rows = await (isLocked ? both.for("update") : both);
  const into = rows.find(({ id }) => id === intoId);
  const from = rows.find(({ id }) => id === fromId);
  if (!into || !from) throw notFound("التاجر");
  return { into, from };
}

/** أول ما يمنع الضم الآن، بما يُفعل حتى يصير ممكناً */
async function blockOf(tx: Tx, into: Row, from: Row): Promise<string | null> {
  if (into.id === from.id) return "هذا هو الحساب نفسه";
  if (from.mergedInto !== null) return "ضُم هذا الحساب من قبل";
  if (!into.isActive) return "الحساب الباقي متوقف. شغّله أولاً";
  if (into.payeeId !== null || from.payeeId !== null) return "مال أحدهما يستلمه شريكه";
  const ids = [into.id, from.id];
  const special =
    (await tx.$count(carriers, inArray(carriers.merchantId, ids))) +
    (await tx.$count(partners, inArray(partners.merchantId, ids)));
  if (special > 0) return "شركة التوصيل والشريك لا يُضم حسابهما";
  if (into.branchId !== from.branchId) {
    return "حساباهما في فرعين، والدفعة تخرج من صندوق واحد. انقل أحدهما إلى فرع الآخر أولاً";
  }
  const hasOpen = and(eq(payouts.merchantId, from.id), PAYOUT_IS_OPEN);
  if ((await tx.$count(payouts, hasOpen)) > 0) {
    return "للمكرر دفعة لم تنتهِ. أنهِها أو ألغِها أولاً";
  }
  const hasAdvance = and(
    eq(advances.merchantId, from.id),
    inArray(advances.status, ["requested", "approved", "open"]),
  );
  if ((await tx.$count(advances, hasAdvance)) > 0) {
    return "للمكرر سلفة لم تنتهِ. سددها أو ارفضها أولاً";
  }
  return null;
}

/** يُغلق المكرر، ومعه ما ضُم إليه قبله، ويصير ما لم يُدفع للباقي. ما دُفع يبقى في كشفه كما كان */
async function handOverMoney(tx: Tx, into: Row, from: Row): Promise<void> {
  const twins = or(eq(merchants.id, from.id), eq(merchants.mergedInto, from.id));
  const moved = await tx
    .update(merchants)
    .set({
      ...{ isActive: false, stopReason: `ضُم إلى ${into.name}`, trustReason: null },
      ...{ mergedInto: into.id, payeeId: into.id },
    })
    .where(twins)
    .returning({ id: merchants.id });
  const ids = moved.map(({ id }) => id);
  await tx
    .update(merchantDues)
    .set({ payeeId: into.id })
    .where(and(isOneOf(merchantDues.merchantId, ids), UNPAID));
}

/**
 * من له متاجر يختار واحداً منها لكل شحنة. فإذا كان لأحدهما متاجر صار لكل مكان متجر باسمه،
 * وإن لم يكن لأي منهما فهو المكان نفسه كُتب مرتين.
 */
async function placesToOpen(tx: Tx, into: Row, from: Row): Promise<Place[]> {
  const all = await tx
    .select()
    .from(stores)
    .where(inArray(stores.merchantId, [into.id, from.id]))
    .orderBy(stores.id);
  const activeOf = ({ id }: Row) => all.filter((s) => s.merchantId === id && s.isActive);
  const [own, his] = [activeOf(into), activeOf(from)];
  if (own.length === 0 && his.length === 0) return [];
  const taken = new Set(all.filter((s) => s.merchantId === into.id).map(({ name }) => name));
  const wanted = [...(own.length > 0 ? [] : [into]), ...(his.length > 0 ? his : [from])];
  return wanted.flatMap(({ name, branchId, address, pickupCourierId }) => {
    if (taken.has(name)) return [];
    taken.add(name);
    return [{ name, branchId, address, pickupCourierId }];
  });
}

const hasKey = async (tx: Tx, merchantId: number): Promise<boolean> =>
  onlyRow(
    await tx
      .select({ keys: count() })
      .from(merchantKeys)
      .innerJoin(merchantMembers, eq(merchantMembers.id, merchantKeys.memberId))
      .where(
        and(
          eq(merchantKeys.merchantId, merchantId),
          eq(merchantKeys.mode, "live"),
          isNull(merchantMembers.stoppedAt),
        ),
      ),
  ).keys > 0;

const hasAgreement = async (tx: Tx, merchantId: number): Promise<boolean> => {
  const isRunning = and(
    eq(agreements.merchantId, merchantId),
    eq(agreements.status, "agreed"),
    sql`(${agreements.endsAt} is null or ${agreements.endsAt} > now())`,
  );
  return (await tx.$count(agreements, isRunning)) > 0;
};
