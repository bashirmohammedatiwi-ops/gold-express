/** الفرع باسمه كما كتبه من ملأ ملفاً، بهمزة أو بدونها */
import { placeKey } from "@dahab/shared";
import type { Tx } from "../../db/client.ts";
import { branches } from "../../db/schema/index.ts";
import { invalidField } from "../../lib/errors.ts";

/** «فرع النجف» و«النجف» اسم واحد */
const keyOf = (name: string) => placeKey(name).replace(/^فرع /, "");

export async function branchesByName(tx: Tx): Promise<{
  find: (name: string) => number | undefined;
  /** يرفض ما كُتب إذا لم نعرفه */
  of: (name: string) => number;
}> {
  const rows = await tx.select({ id: branches.id, name: branches.name }).from(branches);
  const ids = new Map(rows.map(({ id, name }) => [keyOf(name), id]));
  const find = (name: string) => ids.get(keyOf(name));
  return {
    find,
    of: (name) => {
      const id = find(name);
      if (id === undefined) throw invalidField("branch", `لا يوجد فرع اسمه «${name}»`);
      return id;
    },
  };
}
