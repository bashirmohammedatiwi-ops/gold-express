/**
 * متاجر التاجر في حسابه الواحد، يفتحها صاحبه بنفسه في فرعه: السعر نفسه والمندوب نفسه.
 * متجر في محافظة أخرى يغيّر الأجرة والفرع الذي يستلم، فنفتحه نحن.
 */
import {
  MOST_STORES,
  type OwnStore,
  type OwnStoreAdded,
  type ownStoreBody,
  type ownStoreEditBody,
} from "@dahab/shared";
import { and, asc, eq, inArray, isNull, ne, notExists, sql } from "drizzle-orm";
import type { z } from "zod";
import { type Db, elevated, onlyRow, type Tx } from "../../db/client.ts";
import {
  handovers,
  merchantKeys,
  merchantMemberStores,
  merchantMembers,
  merchantOrderTemplates,
  merchantSalesChannels,
  merchants,
  pickups,
  shipments,
  shipmentUploads,
  stores,
} from "../../db/schema/index.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { changes, writeAudit } from "../../lib/audit.ts";
import { AppError, invalidField, notFound } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import { branchNameOf } from "../../lib/scope.ts";

/** نقل شحناته إلى متجره الأول يقفلها ثواني. من له أكثر من هذا يفتحه موظفنا في وقت هادئ */
const MOST_MOVED = 20_000;

export class OwnStores {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(member: Member): Promise<OwnStore[]> {
    return this.#db.asMember(member, (tx) => storesOf(tx, member));
  }

  add(
    member: Member,
    input: z.output<typeof ownStoreBody>,
    meta: RequestMeta,
  ): Promise<OwnStoreAdded> {
    return this.#db.asMember(member, async (tx) => {
      const known = await lockStores(tx, member);
      if (known.length >= MOST_STORES) {
        throw new AppError(409, "stores_full", `وصل حسابك إلى ${MOST_STORES} متجراً. تواصل معنا`);
      }
      assertNameFree(known, input.name);
      const open = known.filter(({ isActive }) => isActive);
      const main = open[0] ?? (await openMain(tx, member, known, input.name, meta));
      await insertStore(tx, member, input, meta);
      return {
        stores: await storesOf(tx, member),
        // قبل هذا كان المتجر واحداً، فلم يكن المفتاح يحتاج أن يكتبه
        keysToFix: open.length > 1 ? [] : await keepKeysAt(tx, member, main.id),
      };
    });
  }

  edit(
    member: Member,
    id: number,
    input: z.output<typeof ownStoreEditBody>,
    meta: RequestMeta,
  ): Promise<OwnStore[]> {
    return this.#db.asMember(member, async (tx) => {
      const known = await lockStores(tx, member);
      const before = known.find((store) => store.id === id);
      if (!before) throw notFound("المتجر");
      const others = known.filter((store) => store.id !== id);
      assertNameFree(others, input.name);
      if (!input.isActive && before.isActive && !others.some(({ isActive }) => isActive)) {
        throw new AppError(409, "last_store", "هذا متجرك المفتوح الوحيد، فلا يُوقف");
      }
      const diff = changes({ ...before }, input);
      if (!diff) return known;
      await tx
        .update(stores)
        .set({ ...input, updatedAt: new Date() })
        .where(and(eq(stores.id, id), eq(stores.merchantId, member.merchantId)));
      await log(tx, meta, member, "store.updated", { id, name: input.name }, diff);
      return storesOf(tx, member);
    });
  }
}

const storesOf = (tx: Tx, { merchantId }: Member): Promise<OwnStore[]> =>
  tx
    .select({
      id: stores.id,
      name: stores.name,
      address: stores.address,
      isActive: stores.isActive,
      branchName: branchNameOf(stores.branchId),
    })
    .from(stores)
    .where(eq(stores.merchantId, merchantId))
    .orderBy(asc(stores.id));

/** اثنان يفتحان متجراً معاً: الثاني يرى ما فتحه الأول */
async function lockStores(tx: Tx, member: Member): Promise<OwnStore[]> {
  await elevated(tx, () =>
    tx
      .select({ id: merchants.id })
      .from(merchants)
      .where(eq(merchants.id, member.merchantId))
      .for("update"),
  );
  return storesOf(tx, member);
}

function assertNameFree(known: readonly OwnStore[], name: string): void {
  if (known.some((store) => store.name === name)) {
    throw invalidField("name", "عندك متجر بهذا الاسم. قد يكون متوقفاً");
  }
}

async function insertStore(
  tx: Tx,
  member: Member,
  input: z.output<typeof ownStoreBody>,
  meta: RequestMeta,
): Promise<{ id: number }> {
  const { merchantId, branchId } = member;
  const store = onlyRow(
    await tx
      .insert(stores)
      .values({ ...input, merchantId, branchId })
      .returning({ id: stores.id, name: stores.name }),
  );
  await log(tx, meta, member, "store.created", store, { after: input });
  return store;
}

/**
 * كان حسابه نفسه هو المتجر. صار له اسم بين متاجره، وينتقل إليه كل ما كان بلا متجر: شحناته،
 * وطلبات المندوب، وموظفون كانوا يعملون على ما لا متجر له.
 */
async function openMain(
  tx: Tx,
  member: Member,
  known: readonly OwnStore[],
  newName: string,
  meta: RequestMeta,
): Promise<{ id: number }> {
  const { merchantId } = member;
  const name = member.merchantName;
  if (name === newName) throw invalidField("name", "هذا اسم حسابك، وصار اسم متجرك الأول");
  const same = known.find((store) => store.name === name);
  if (same) throw new AppError(409, "stores_closed", "أعد فتح متجرك الأول، ثم أضف متجراً آخر");
  const [address] = await tx
    .select({ address: merchants.address })
    .from(merchants)
    .where(eq(merchants.id, merchantId));
  const main = await insertStore(tx, member, { name, address: address?.address ?? null }, meta);
  await elevated(tx, async () => {
    const loose = and(eq(shipments.merchantId, merchantId), isNull(shipments.storeId));
    const moving = await tx
      .select({ id: shipments.id })
      .from(shipments)
      .where(loose)
      .orderBy(asc(shipments.id))
      .limit(MOST_MOVED + 1)
      .for("update");
    if (moving.length > MOST_MOVED) {
      throw new AppError(409, "too_many", "شحناتك كثيرة، فيفتح فرعك المتجر لك. تواصل معنا");
    }
    await tx.update(shipments).set({ storeId: main.id, storeName: name }).where(loose);
    for (const table of [
      handovers,
      pickups,
      shipmentUploads,
      merchantSalesChannels,
      merchantOrderTemplates,
    ]) {
      await tx
        .update(table)
        .set({ storeId: main.id })
        .where(and(eq(table.merchantId, merchantId), isNull(table.storeId)));
    }
    await tx.insert(merchantMemberStores).select(
      tx
        .select({
          memberId: merchantMembers.id,
          storeId: sql<number>`${main.id}::int`.as("store_id"),
          merchantId: merchantMembers.merchantId,
        })
        .from(merchantMembers)
        .where(
          and(
            eq(merchantMembers.merchantId, merchantId),
            eq(merchantMembers.allStores, false),
            notExists(
              tx
                .select({ one: sql`1` })
                .from(merchantMemberStores)
                .where(eq(merchantMemberStores.memberId, merchantMembers.id)),
            ),
          ),
        ),
    );
  });
  return main;
}

/**
 * مفتاح يرسل بلا متجر يقف يوم يصير للحساب متجران. فيبقى على المتجر الذي كان يعمل فيه، وللجديد
 * مفتاح آخر. ومن يقرأ المال يرى الحساب كله دائماً، فيعود اسمه ليكتب صاحبه المتجر في نظامه.
 * والمفتاح الذي أضاف المتجر بنفسه يعرف متاجره، فيبقى لها كلها.
 */
const keepKeysAt = (tx: Tx, member: Member, storeId: number): Promise<string[]> =>
  elevated(tx, async () => {
    const { merchantId } = member;
    const keys = await tx
      .select({
        id: merchantMembers.id,
        name: merchantKeys.name,
        seesMoney: sql<boolean>`'money.use' = any (${merchantMembers.powers})`,
      })
      .from(merchantMembers)
      .innerJoin(merchantKeys, eq(merchantKeys.memberId, merchantMembers.id))
      .where(
        and(
          eq(merchantMembers.merchantId, merchantId),
          eq(merchantMembers.job, "store_manager"),
          eq(merchantMembers.allStores, true),
          isNull(merchantMembers.stoppedAt),
          ne(merchantMembers.id, member.id),
        ),
      );
    const kept = keys.filter(({ seesMoney }) => !seesMoney).map(({ id }) => id);
    if (kept.length > 0) {
      await tx
        .update(merchantMembers)
        .set({ allStores: false })
        .where(inArray(merchantMembers.id, kept));
      await tx
        .insert(merchantMemberStores)
        .values(kept.map((memberId) => ({ merchantId, memberId, storeId })));
    }
    return keys.filter(({ seesMoney }) => seesMoney).map(({ name }) => name);
  });

const log = (
  tx: Tx,
  meta: RequestMeta,
  member: Member,
  action: "store.created" | "store.updated",
  { id, name }: { id: number; name: string },
  diff: { before?: Record<string, unknown>; after: Record<string, unknown> },
) =>
  writeAudit(tx, meta, {
    ...{ actor: null, member, merchantId: member.merchantId, branchId: member.branchId },
    ...{ action, entity: { id, label: name }, ...diff },
  });
