import { MOST_SAVED_SEARCHES, type SavedSearch } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { actorOf, createWorld, type World } from "../../../test/world.ts";
import { savedSearches } from "../../db/schema/index.ts";

let w: World;
let mine: string;
let colleague: string;
beforeAll(async () => {
  w = await createWorld();
  const add = async (role: string) =>
    w.signIn(await w.addPerson(role, "branch", { branchId: w.najaf.id }));
  [mine, colleague] = [await add("operations"), await add("operations")];
});
afterAll(() => w.close());

const PATH = "/api/saved-searches";
const list = (cookie: string) => w.must<SavedSearch[]>(cookie, "GET", PATH);
const save = (cookie: string, name: string, filters: object) =>
  w.call(cookie, "POST", PATH, { name, filters });

test("ما حفظته لي وحدي، و«اليوم» يبقى كما كُتب، والاسم نفسه يحدّث", async () => {
  const filters = { deliveredFrom: "today", deliveredTo: "today", columns: "amount,fee" };
  expect((await save(mine, "سُلّمت اليوم", filters)).statusCode).toBe(201);
  expect(await list(mine)).toMatchObject([{ name: "سُلّمت اليوم", filters }]);
  expect(await list(colleague)).toEqual([]);

  await save(mine, "سُلّمت اليوم", { late: "true" });
  const [saved, another] = await list(mine);
  expect(another).toBeUndefined();
  expect(saved?.filters).toEqual({ late: "true" });

  const remove = (cookie: string) => w.call(cookie, "DELETE", `${PATH}/${saved?.id}`);
  expect((await remove(colleague)).statusCode).toBe(404);
  expect((await remove(mine)).statusCode).toBe(200);
  expect(await list(mine)).toEqual([]);
});

test("القاعدة تعزل وحدها: لا يقرأ أحد بحث غيره ولا يحذفه", async () => {
  await save(mine, "المتأخرة", { late: "true" });
  const { rows } = await w.owner.query(
    "select id from users where id not in (select user_id from saved_searches)",
  );
  const other = actorOf("operations", rows[0].id, { branchId: w.najaf.id });
  await w.db.asActor(other, async (tx) => {
    expect(await tx.select().from(savedSearches)).toEqual([]);
    expect(await tx.delete(savedSearches).returning()).toEqual([]);
  });
});

test("بحث لا يفتح لا يُحفظ، ولا أكثر مما يُقرأ في سطر", async () => {
  for (const filters of [{}, { idleDays: "x" }, { columns: "salary" }, { cursor: "5" }]) {
    expect((await save(colleague, "خطأ", filters)).statusCode, JSON.stringify(filters)).toBe(422);
  }
  for (let i = 0; i < MOST_SAVED_SEARCHES; i++) {
    expect((await save(colleague, `بحث ${i}`, { late: "true" })).statusCode).toBe(201);
  }
  expect((await save(colleague, "واحد زائد", { late: "true" })).json().code).toBe(
    "too_many_searches",
  );
  expect((await save(colleague, "بحث 3", { open: "true" })).statusCode).toBe(201);
  expect(await list(colleague)).toHaveLength(MOST_SAVED_SEARCHES);
});
