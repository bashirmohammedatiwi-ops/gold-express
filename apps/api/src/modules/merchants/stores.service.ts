/** متاجر التاجر */
import { type Store, scopeContains, type storeBody, type storeUpdateBody } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import type { z } from "zod";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { branches, merchants, stores } from "../../db/schema/index.ts";
import type { Actor, RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { forbidden, invalidField, notFound } from "../../lib/errors.ts";
import { branchNameOf, merchantsInScope } from "../../lib/scope.ts";
import { raisesFees } from "../prices/price-notice.ts";

export const storesOf = (tx: Tx, merchantId: number): Promise<Store[]> =>
  tx
    .select({
      id: stores.id,
      name: stores.name,
      branchId: stores.branchId,
      branchName: branchNameOf(stores.branchId),
      address: stores.address,
      isActive: stores.isActive,
    })
    .from(stores)
    .where(eq(stores.merchantId, merchantId))
    .orderBy(asc(stores.name));

const describe = (store: Store) => ({
  name: store.name,
  branch: store.branchName,
  address: store.address,
  isActive: store.isActive,
});

export class StoresService {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  create(actor: Actor, merchantId: number, input: z.output<typeof storeBody>, meta: RequestMeta) {
    return this.#db.asActor(actor, async (tx) => {
      const merchant = await this.#merchant(tx, actor, merchantId);
      await this.#assertBranch(tx, actor, input.branchId);
      const { id } = onlyRow(
        await tx
          .insert(stores)
          .values({ ...input, merchantId })
          .returning({ id: stores.id }),
      );
      const store = await this.#one(tx, merchantId, id);
      await writeAudit(tx, meta, {
        actor,
        action: "store.created",
        entity: { id, label: store.name },
        branchId: store.branchId,
        after: { ...describe(store), merchant: merchant.name },
      });
      return { id };
    });
  }

  update(
    actor: Actor,
    id: number,
    input: z.output<typeof storeUpdateBody>,
    meta: RequestMeta,
  ): Promise<void> {
    return this.#db.asActor(actor, async (tx) => {
      const [row] = await tx.select().from(stores).where(eq(stores.id, id)).for("update");
      if (!row) throw notFound("المتجر");
      if (Object.keys(input).length === 0) return;
      if (input.branchId !== undefined) await this.#assertBranch(tx, actor, input.branchId);
      const before = await this.#one(tx, row.merchantId, id);
      await tx.update(stores).set(input).where(eq(stores.id, id));
      const after = await this.#one(tx, row.merchantId, id);
      if (after.branchId !== before.branchId) {
        const { priceListId } = await this.#merchant(tx, actor, row.merchantId);
        const sender = { merchantId: row.merchantId, storeId: id, priceListId };
        const raises = await raisesFees(
          tx,
          { ...sender, originBranchId: before.branchId },
          { ...sender, originBranchId: after.branchId },
        );
        if (raises) {
          throw invalidField(
            "branchId",
            "أسعار هذا الفرع أعلى. أعدّ للمتجر سعراً متفقاً عليه من الفرع الجديد أولاً",
          );
        }
      }
      const diff = changes(describe(before), describe(after));
      if (!diff) return;
      await writeAudit(tx, meta, {
        actor,
        action: "store.updated",
        entity: { id, label: after.name },
        branchId: after.branchId,
        ...diff,
      });
    });
  }

  async #merchant(tx: Tx, actor: Actor, id: number) {
    const [row] = await tx
      .select({ name: merchants.name, priceListId: merchants.priceListId })
      .from(merchants)
      .where(and(eq(merchants.id, id), merchantsInScope(actor)));
    if (!row) throw notFound("التاجر");
    return row;
  }

  async #assertBranch(tx: Tx, actor: Actor, branchId: number): Promise<void> {
    const [branch] = await tx.select().from(branches).where(eq(branches.id, branchId));
    if (!branch) throw invalidField("branchId", "الفرع غير موجود");
    const place = {
      scope: "branch",
      regionId: null,
      branchId,
      branchRegionId: branch.regionId,
    } as const;
    if (!scopeContains(actor, place)) throw forbidden();
  }

  async #one(tx: Tx, merchantId: number, id: number): Promise<Store> {
    const store = (await storesOf(tx, merchantId)).find((s) => s.id === id);
    if (!store) throw notFound("المتجر");
    return store;
  }
}
