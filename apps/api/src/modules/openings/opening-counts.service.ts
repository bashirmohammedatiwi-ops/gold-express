/** نقد الفرع ليلة النقل: صاحب الصندوق يعدّ، وشاهد يؤكد، والإدارة تكتب رقم الدفتر القديم دون أن ترى العدّ */
import { can, type Opening, type openingBookedBody, type openingDebtBody } from "@dahab/shared";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Db, Tx } from "../../db/client.ts";
import { openingCounts, openingDebts, users } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { AppError, forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { changeOpening } from "./opening-change.ts";
import type { OpeningRecord } from "./opening-rows.ts";
import { saveOpening, UNSIGNED, uploadersOf } from "./opening-store.ts";
import { seesCount } from "./opening-view.ts";

type CountRow = typeof openingCounts.$inferSelect;

export class OpeningCounts {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  count(actor: Actor, id: number, counted: number, meta: RequestMeta): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      if (actor.branchId !== row.branchId) throw forbidden("يعدّ الصندوق صاحبه في الفرع نفسه");
      const values = { counted, witnessId: null, witnessName: null, witnessedAt: null };
      await tx
        .insert(openingCounts)
        .values({
          ...{ openingId: id, userId: actor.id, userName: actor.fullName, isCourier: false },
          ...values,
        })
        .onConflictDoUpdate({
          target: [openingCounts.openingId, openingCounts.userId],
          set: values,
        });
      await saveOpening(tx, id, UNSIGNED);
      return { action: "opening.counted", after: { counted } };
    });
  }

  /** يعدّه الشاهد أمام صاحبه ويكتب ما عدّه هو. لا يرى رقم صاحبه */
  witness(
    actor: Actor,
    { id, userId }: { id: number; userId: string },
    counted: number,
    meta: RequestMeta,
  ): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      if (can(actor, "cash.receive")) throw forbidden("الشاهد من خارج المحاسبة");
      if (actor.branchId !== row.branchId) throw forbidden("الشاهد من الفرع نفسه");
      if (userId === actor.id) throw forbidden("يشهد على صندوقك غيرك");
      const box = await countOf(tx, id, userId);
      if (!box || box.counted === null) throw notFound("الصندوق");
      if (box.witnessId !== null) throw new AppError(409, "already_witnessed", "عليه شاهد من قبل");
      if (box.counted !== counted) {
        throw invalidField("counted", "يختلف عن عدّ صاحبه. عدّاه معاً، ويكتب كل منكما ما عدّه");
      }
      await tx
        .update(openingCounts)
        .set({ witnessId: actor.id, witnessName: actor.fullName, witnessedAt: new Date() })
        .where(isCount(id, userId));
      await saveOpening(tx, id, UNSIGNED);
      return { action: "opening.witnessed", after: { box: box.userName, counted } };
    });
  }

  booked(
    actor: Actor,
    { id, userId }: { id: number; userId: string },
    { booked, commission, isCourier }: z.output<typeof openingBookedBody>,
    meta: RequestMeta,
  ): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      await assertOffice(tx, actor, row);
      const user = await userIn(tx, row.branchId, userId);
      const known = await countOf(tx, id, userId);
      if (known && known.isCourier !== isCourier && known.counted !== null) {
        throw invalidField("isCourier", "عدّ صندوقه، فليس مندوباً لم ينتهِ يومه");
      }
      // من رأى الفرق لا يغيّر رقم الدفتر ليخفيه
      if (known && known.counted !== null && seesCount(actor, row, known)) {
        throw new AppError(409, "count_seen", "ظهر العدّ، فلا يتغير رقم الدفتر. الفرق تفتح له قضية");
      }
      if (!isCourier && commission > 0) throw invalidField("commission", "العمولة للمندوب وحده");
      const values = { booked, commission, isCourier, bookedBy: actor.id };
      await tx
        .insert(openingCounts)
        .values({ openingId: id, userId, userName: user.fullName, ...values })
        .onConflictDoUpdate({
          target: [openingCounts.openingId, openingCounts.userId],
          set: values,
        });
      await saveOpening(tx, id, { gapReasons: {} });
      return { action: "opening.booked", after: { box: user.fullName, booked, commission } };
    });
  }

  addDebt(
    actor: Actor,
    id: number,
    input: z.output<typeof openingDebtBody>,
    meta: RequestMeta,
  ): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      await assertOffice(tx, actor, row);
      const user = await userIn(tx, row.branchId, input.userId);
      if (input.instalment > input.amount) throw invalidField("instalment", "القسط أكبر من الدين");
      await tx
        .insert(openingDebts)
        .values({ ...input, openingId: id, userName: user.fullName, addedBy: actor.id });
      const { amount, paper } = input;
      return { action: "opening.debt_added", after: { employee: user.fullName, amount, paper } };
    });
  }

  removeDebt(
    actor: Actor,
    { id, debtId }: { id: number; debtId: number },
    meta: RequestMeta,
  ): Promise<Opening> {
    return changeOpening(this.#db, { actor, id, meta }, async (tx, row) => {
      await assertOffice(tx, actor, row);
      const [debt] = await tx
        .delete(openingDebts)
        .where(and(eq(openingDebts.openingId, id), eq(openingDebts.id, debtId)))
        .returning();
      if (!debt) throw notFound("الدين");
      const after = { employee: debt.userName, amount: debt.amount };
      return { action: "opening.debt_removed", after };
    });
  }
}

const isCount = (openingId: number, userId: string) =>
  and(eq(openingCounts.openingId, openingId), eq(openingCounts.userId, userId));
const countOf = async (tx: Tx, id: number, userId: string): Promise<CountRow | undefined> =>
  (await tx.select().from(openingCounts).where(isCount(id, userId)))[0];

/** أرقام المطابقة من سجلات الإدارة، ومن رفع ملفات الفرع لا يطابقها */
export async function assertOffice(tx: Tx, actor: Actor, { id }: OpeningRecord): Promise<void> {
  if (actor.scope !== "company") throw forbidden("تُدخلها محاسبة الإدارة العامة");
  if ((await uploadersOf(tx, id)).includes(actor.id)) {
    throw forbidden("رفعت ملفات هذا الفرع، فيُدخل أرقام المطابقة غيرك");
  }
}

async function userIn(tx: Tx, branchId: number, id: string) {
  const [user] = await tx
    .select({ fullName: users.fullName })
    .from(users)
    .where(and(eq(users.id, id), eq(users.branchId, branchId)));
  if (!user) throw invalidField("userId", "الموظف ليس في هذا الفرع");
  return user;
}
