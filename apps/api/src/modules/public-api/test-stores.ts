/** متاجر أضافها المفتاح التجريبي: تعمل مع شحناته وحدها، ولا يعرفها عملنا ولا صاحب الحساب */
import { type ApiStore, type ApiStoreInput, MOST_STORES } from "@dahab/shared";
import { and, asc, eq } from "drizzle-orm";
import { type Db, onlyRow, type Tx } from "../../db/client.ts";
import { TEST_STORES_FROM, testStores } from "../../db/schema/index.ts";
import type { Member } from "../../lib/member.ts";
import { assertOwnStore, openStores, storeAmong } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import type { ApiStores } from "./store.routes.ts";

export const isTestStore = (id: number | null): boolean => id !== null && id >= TEST_STORES_FROM;

/** الحقيقية وما أضافه. ما أضافه لا يراه مفتاح لمتاجر بعينها */
export const storesForTest = async (tx: Tx, member: Member): Promise<ApiStore[]> => [
  ...(await openStores(tx, member)),
  ...(await tx
    .select({ id: testStores.id, name: testStores.name, address: testStores.address })
    .from(testStores)
    .where(eq(testStores.merchantId, member.merchantId))
    .orderBy(asc(testStores.id))),
];

export const testStoreFor = async (tx: Tx, member: Member, asked: number | null) =>
  storeAmong(await storesForTest(tx, member), asked);

export async function assertTestStore(tx: Tx, member: Member, storeId: number): Promise<void> {
  if (!isTestStore(storeId)) return assertOwnStore(tx, member, storeId);
  const his = and(eq(testStores.id, storeId), eq(testStores.merchantId, member.merchantId));
  if ((await tx.$count(testStores, his)) > 0) return;
  throw new ApiProblem(422, "unknown_store", "store_id");
}

export class TestStores implements ApiStores {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  list(member: Member): Promise<ApiStore[]> {
    return this.#db.asMember(member, (tx) => storesForTest(tx, member));
  }

  /** أول متجر يفتح معه متجراً باسم الحساب، كما في الحقيقي، فيرى المبرمج متى يلزمه store_id */
  async add(member: Member, { name, address }: ApiStoreInput) {
    return this.#db.asMember(member, async (tx) => {
      const { merchantId, merchantName } = member;
      const open = await storesForTest(tx, member);
      const answer = (stores: ApiStore[], store: ApiStore) => ({
        store,
        ...{ stores, keys_to_fix: [] },
      });
      const same = open.find((store) => store.name === name);
      if (same) return { isNew: false, added: answer(open, same) };
      if (open.length >= MOST_STORES) throw new ApiProblem(409, "stores_full");
      if (name === merchantName) throw new ApiProblem(409, "store_name_taken", "name");
      const save = async (values: ApiStoreInput): Promise<ApiStore> => {
        const { id } = onlyRow(
          await tx
            .insert(testStores)
            .values({ merchantId, ...values })
            .returning({ id: testStores.id }),
        );
        return { id, ...values };
      };
      if (open.length === 0) open.push(await save({ name: merchantName, address: null }));
      const store = await save({ name, address });
      return { isNew: true, added: answer([...open, store], store) };
    });
  }
}
