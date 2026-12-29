/** متاجر الحساب الحقيقية من نظام التاجر أو منصته، بقواعد التطبيق نفسها */
import type { ApiStore, ApiStoreAdded, ApiStoreInput, OwnStore } from "@dahab/shared";
import type { Db } from "../../db/client.ts";
import type { RequestMeta } from "../../lib/actor.ts";
import { AppError } from "../../lib/errors.ts";
import type { Member } from "../../lib/member.ts";
import type { OwnStores } from "../merchant-shop/own-stores.ts";
import { openStores } from "./api-place.ts";
import { ApiProblem } from "./api-problem.ts";
import type { ApiStores } from "./store.routes.ts";

export class LiveStores implements ApiStores {
  readonly #db: Db;
  readonly #stores: Pick<OwnStores, "list" | "add">;

  constructor(db: Db, stores: Pick<OwnStores, "list" | "add">) {
    this.#db = db;
    this.#stores = stores;
  }

  list(member: Member): Promise<ApiStore[]> {
    return this.#db.asMember(member, (tx) => openStores(tx, member));
  }

  /** الاسم لا يتكرر في الحساب، فإرساله ثانية بعد انقطاع الاتصال يعيد المتجر نفسه */
  async add(member: Member, input: ApiStoreInput, meta: RequestMeta) {
    if (!member.isMerchantActive) throw new ApiProblem(403, "merchant_stopped");
    const before = await this.#named(member, input.name);
    if (before) return { isNew: false, added: before };
    try {
      const { stores, keysToFix } = await this.#stores.add(member, input, meta);
      return { isNew: true, added: addedTo(stores, input.name, keysToFix) };
    } catch (error) {
      if (!(error instanceof AppError && error.fields?.name)) throw error;
      // سبقه طلب آخر بالاسم نفسه، أو هو اسم الحساب
      const first = await this.#named(member, input.name);
      if (!first) throw new ApiProblem(409, "store_name_taken", "name");
      return { isNew: false, added: first };
    }
  }

  async #named(member: Member, name: string): Promise<ApiStoreAdded | null> {
    const stores = await this.#stores.list(member);
    const same = stores.find((store) => store.name === name);
    if (!same) return null;
    if (!same.isActive) throw new ApiProblem(409, "store_closed", "name");
    return addedTo(stores, name, []);
  }
}

function addedTo(stores: readonly OwnStore[], wanted: string, keys: string[]): ApiStoreAdded {
  const open = stores
    .filter(({ isActive }) => isActive)
    .map(({ id, name, address }) => ({ id, name, address }));
  const store = open.find(({ name }) => name === wanted);
  if (!store) throw new Error("the new store is not among the stores");
  return { store, stores: open, keys_to_fix: keys };
}
