/** قائمة بضاعة التاجر. يكتبها من يكتب الطلبات، فيضيف ما ينقصها وهو يكتب */
import { MOST_GOODS, type OwnGood, type ownGoodBody, type ownGoodEditBody } from "@dahab/shared";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { merchantGoods } from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";

const COLUMNS = {
  id: merchantGoods.id,
  name: merchantGoods.name,
  price: merchantGoods.price,
  isActive: merchantGoods.isActive,
};
const mine = ({ merchantId }: Member) => eq(merchantGoods.merchantId, merchantId);

export class OwnGoods {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  /** كلها، فالبحث فيها على الهاتف. المخفية في آخرها */
  list(member: Member): Promise<OwnGood[]> {
    return this.#db.asMember(member, (tx) =>
      tx
        .select(COLUMNS)
        .from(merchantGoods)
        .where(mine(member))
        .orderBy(desc(merchantGoods.isActive), asc(merchantGoods.name)),
    );
  }

  add(member: Member, input: z.output<typeof ownGoodBody>, meta: RequestMeta): Promise<OwnGood> {
    return this.#db.asMember(member, async (tx) => {
      if ((await tx.$count(merchantGoods, mine(member))) >= MOST_GOODS) {
        throw new AppError(409, "goods_full", `وصلت قائمتك إلى ${MOST_GOODS} بضاعة`);
      }
      const [good] = await tx
        .insert(merchantGoods)
        .values({ merchantId: member.merchantId, ...input })
        .onConflictDoNothing()
        .returning(COLUMNS);
      if (!good) throw nameTaken();
      await log(tx, meta, member, "own_goods.added", good, { after: input });
      return good;
    });
  }

  edit(
    member: Member,
    id: number,
    input: z.output<typeof ownGoodEditBody>,
    meta: RequestMeta,
  ): Promise<OwnGood> {
    return this.#db.asMember(member, async (tx) => {
      const his = and(mine(member), eq(merchantGoods.id, id));
      const [before] = await tx.select(COLUMNS).from(merchantGoods).where(his).for("update");
      if (!before) throw notFound("البضاعة");
      const diff = changes(before, input);
      if (!diff) return before;
      const twin = and(mine(member), eq(merchantGoods.name, input.name), ne(merchantGoods.id, id));
      if ((await tx.$count(merchantGoods, twin)) > 0) throw nameTaken();
      const after = onlyRow(
        await tx
          .update(merchantGoods)
          .set({ ...input, updatedAt: new Date() })
          .where(his)
          .returning(COLUMNS),
      );
      await log(tx, meta, member, "own_goods.changed", after, diff);
      return after;
    });
  }
}

const nameTaken = () => invalidField("name", "عندك بضاعة بهذا الاسم. قد تكون مخفية");

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action: "own_goods.added" | "own_goods.changed",
  { id, name }: OwnGood,
  diff: { before?: Record<string, unknown>; after: Record<string, unknown> },
) =>
  writeAudit(tx, meta, {
    ...{ actor: null, member, merchantId: member.merchantId, branchId: member.branchId },
    ...{ action, entity: { id, label: name }, ...diff },
  });
