import type { Manifest, ManifestFile, OwnManifestFile } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;

beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const list = async (query = "", cookie = w.cookies.supervisor) =>
  (await w.must<{ items: Manifest[] }>(cookie, "GET", `/api/manifests?${query}`)).items;
const latestOf = async (person: Person) => {
  const [latest] = await list(`courierId=${person.id}`);
  if (!latest) throw new Error("no manifest");
  return latest;
};
const file = (id: number, cookie = w.cookies.supervisor) =>
  w.must<ManifestFile>(cookie, "GET", `/api/manifests/${id}`);
const endings = async (id: number) =>
  Object.fromEntries((await file(id)).items.map(({ number, ending }) => [number, ending]));
const handOver = (number: string, to: Person) =>
  w.scanAll(w.cookies.store, "hand_over", [number], { courierId: to.id });
const failed = (number: string, person: Person) =>
  w.mustAct(w.cookies.witness, number, "fail_attempt", {
    ...{ courierId: person.id, reason: "refused" },
  });

test("كل خروج كشف برقمه، وعدد كل نتيجة فيه من حركة شحناته", async () => {
  const { courier, courier2 } = w.people;
  const sold = await w.stored();
  const back = await w.stored();
  const moved = await w.stored();
  const still = await w.stored();
  await w.goOut(courier, sold, back, moved, still);
  expect(await latestOf(courier)).toMatchObject({ count: 4, left: 4, leftAt: null });
  await w.accept(courier);
  const first = await latestOf(courier);
  expect(first.leftAt).not.toBeNull();

  await w.mustAct(w.cookies.courier, sold, "deliver");
  await failed(back, courier);
  await w.mustAct(w.cookies.store, back, "back_to_warehouse");
  await handOver(moved, courier2);
  expect(await latestOf(courier)).toMatchObject({
    ...{ id: first.id, count: 4, delivered: 1, returned: 1, gone: 1, left: 1 },
  });
  expect(await endings(first.id)).toEqual({
    ...{ [sold]: "delivered", [back]: "returned", [moved]: "moved", [still]: null },
  });
  expect(await latestOf(courier2)).toMatchObject({ count: 1, left: 1 });

  // خرج ثانية في اليوم نفسه: كشف جديد، والأول كما هو
  const more = await w.stored();
  await w.goOut(courier, more);
  await w.accept(courier);
  const second = await latestOf(courier);
  expect(second.id).toBeGreaterThan(first.id);
  expect(second).toMatchObject({ count: 1, left: 1 });
  expect((await list(`courierId=${courier.id}`)).map(({ id }) => id)).toEqual([
    second.id,
    first.id,
  ]);

  // أي رقم فيه يفتحه، ورقمه نفسه
  for (const q of [still, String(first.id)]) {
    expect((await list(`q=${q}`)).map(({ id }) => id)).toContain(first.id);
  }
  expect((await list(`q=${moved}`)).map(({ courierId }) => courierId)).toEqual([
    courier2.id,
    courier.id,
  ]);
  expect(await list("q=999999999999")).toEqual([]);
});

test("ما أُخرج قبل أن يغادر لا يبقى في كشفه، والفارغ لا يظهر ويُستعمل رقمه", async () => {
  const { courier2 } = w.people;
  await w.accept(courier2);
  const before = await latestOf(courier2);
  const wrong = await w.stored();
  await w.goOut(courier2, wrong);
  const opened = await latestOf(courier2);
  expect(opened).toMatchObject({ count: 1, leftAt: null });
  await w.mustAct(w.cookies.witness, wrong, "not_reached", { courierId: courier2.id });
  await w.mustAct(w.cookies.store, wrong, "back_to_warehouse");
  expect((await latestOf(courier2)).id).toBe(before.id);
  await w.goOut(courier2, wrong);
  expect(await latestOf(courier2)).toMatchObject({ id: opened.id, count: 1 });
  await w.accept(courier2);
});

test("تصحيح التسليم يعيدها في كشفها نفسه، وما بقي معه أياماً يبقى فيه", async () => {
  const { courier } = w.people;
  const number = await w.stored();
  await w.goOut(courier, number);
  await w.accept(courier);
  const { id } = await latestOf(courier);
  await w.mustAct(w.cookies.courier, number, "deliver");
  expect(await endings(id)).toEqual({ [number]: "delivered" });
  await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "لم تُسلَّم" });
  expect(await endings(id)).toEqual({ [number]: null });
  expect((await latestOf(courier)).id).toBe(id);
  await failed(number, courier);
  await w.mustAct(w.cookies.store, number, "back_to_warehouse");
  expect(await endings(id)).toEqual({ [number]: "returned" });
});

test("مسحتان معاً لمندوب واحد تدخلان كشفاً واحداً", async () => {
  await w.owner.query("delete from courier_leaves");
  const fresh = await w.addPerson("courier", "branch", { branchId: w.basra.id });
  const numbers = await Promise.all([1, 2, 3, 4].map(() => w.stored()));
  const session = await w.openSession(w.cookies.store, "go_out", { courierId: fresh.id });
  await Promise.all(numbers.map((number) => w.scan(w.cookies.store, session, number)));
  expect(await list(`courierId=${fresh.id}`)).toMatchObject([{ count: 4 }]);

  // نسي أن يوافق، وجاء يوم جديد: ما يُمسح له كشف جديد
  await w.owner.query("update courier_manifests set day = day - 1");
  await w.owner.query("delete from courier_days where courier_id = $1", [fresh.id]);
  await w.goOut(fresh, await w.stored());
  const [today, old] = await list(`courierId=${fresh.id}`);
  expect([today?.count, old?.count]).toEqual([1, 4]);
  expect(old?.leftAt).not.toBeNull();
});

test("من يعدّ النقد لا يرى مبلغ ما سُلّم حتى يُعدّ، ولا هاتف زبون كاملاً", async () => {
  const { courier2 } = w.people;
  const [sold, kept] = [await w.stored({ codAmount: 71_000 }), await w.stored()];
  await w.goOut(courier2, sold, kept);
  await w.accept(courier2);
  await w.mustAct(w.cookies.courier2, sold, "deliver");
  const { id } = await latestOf(courier2);
  const amounts = async (cookie: string) =>
    Object.fromEntries((await file(id, cookie)).items.map((i) => [i.number, i.codAmount]));
  expect(await amounts(w.cookies.witness)).toEqual({ [sold]: null, [kept]: 50_000 });
  expect(await amounts(w.cookies.admin)).toEqual({ [sold]: 71_000, [kept]: 50_000 });
  expect((await file(id)).items[0]?.phone).toContain("•");
  const paper = await w.call(
    w.cookies.witness,
    "GET",
    `/api/exports/manifest?format=xlsx&id=${id}`,
  );
  expect(paper.statusCode).toBe(200);
  const again = await w.call(
    w.cookies.witness,
    "GET",
    `/api/exports/manifest?format=xlsx&id=${id}`,
  );
  expect(decodeURIComponent(String(again.headers["content-disposition"]))).toContain("نسخة");
});

test("فرع آخر لا يرى الكشف، والمندوب يرى كشوفه وحده في تطبيقه", async () => {
  const { courier } = w.people;
  const { id } = await latestOf(courier);
  const [other] = await list(`courierId=${w.people.courier2.id}`);
  expect(await list("", w.cookies.mosulManager)).toEqual([]);
  const status = async (cookie: string, url: string) =>
    (await w.call(cookie, "GET", url)).statusCode;
  expect(await status(w.cookies.mosulManager, `/api/manifests/${id}`)).toBe(404);
  expect(await status(w.cookies.courier, `/api/manifests/${id}`)).toBe(403);
  expect(await status(w.cookies.store, `/api/courier-app/manifests/${id}`)).toBe(403);

  const own = await w.must<{ items: Manifest[] }>(
    w.cookies.courier,
    "GET",
    "/api/courier-app/manifests",
  );
  expect(own.items.length).toBeGreaterThan(1);
  expect(own.items.every(({ courierId }) => courierId === courier.id)).toBe(true);
  const mine = await w.must<OwnManifestFile>(
    w.cookies.courier,
    "GET",
    `/api/courier-app/manifests/${id}`,
  );
  expect(mine.items[0]).toMatchObject({ recipientName: "أم حسين", codAmount: 50_000 });
  expect(mine.items[0]).not.toHaveProperty("phone");
  const found = await w.must<{ items: Manifest[] }>(
    w.cookies.courier,
    "GET",
    `/api/courier-app/manifests?q=${mine.items[0]?.number}`,
  );
  expect(found.items[0]?.id).toBe(id);
  expect(await status(w.cookies.courier, `/api/courier-app/manifests/${other?.id}`)).toBe(404);
  expect(
    await status(w.cookies.courier, `/api/exports/my-manifest?format=pdf&id=${other?.id}`),
  ).toBe(404);
});
