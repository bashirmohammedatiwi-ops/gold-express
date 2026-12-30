/** المركز والأطراف لكثير من المناطق مرة واحدة: كلها أو لا شيء، ثم تظهر حيث يُرتب المندوبون */
import type { Area, AreaCouriersList, Governorate } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createBranchWork } from "../../../test/branch-work.ts";

let w: Awaited<ReturnType<typeof createBranchWork>>;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const area = async (name: string, isCenter: boolean, governorate: Governorate = "basra") =>
  (
    await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/areas", {
      ...{ governorate, name, isCenter, branchId: w.basra.id },
    })
  ).id;
const set = (ids: number[], isCenter: boolean, by = w.cookies.admin) =>
  w.call(by, "PUT", "/api/areas/zones", { ids, isCenter });
const zones = async (ids: number[]) =>
  (await w.must<Area[]>(w.cookies.admin, "GET", "/api/areas"))
    .filter(({ id }) => ids.includes(id))
    .map(({ isCenter }) => isCenter);

test("تتغير كلها معاً، ولكل منطقة سطرها في السجل، والإعادة لا تكتب شيئاً", async () => {
  const ids = [await area("القرنة", true), await area("المدينة", true)];
  const first = await set([...ids, ids[0] ?? 0], false);
  expect(first.json()).toEqual({ changed: 2 });
  expect(await zones(ids)).toEqual([false, false]);
  expect((await set(ids, false)).json()).toEqual({ changed: 0 });
  const { rows } = await w.owner.query(
    `select before, after from audit_log where action = 'area.updated' and entity_id = any($1)`,
    [ids.map(String)],
  );
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    before: { center: "مركز المحافظة" },
    after: { center: "أطراف المحافظة" },
  });
});

test("ما يرفع أجرة واحدة منها يوقف الكل، ويسمّيها", async () => {
  const price = (isCenter: boolean, fee: number) =>
    w.must(w.cookies.admin, "POST", "/api/prices", {
      ...{ priceListId: null, originBranchId: null, governorate: "wasit", isCenter, fee },
      effectiveFrom: null,
    });
  await price(true, 4000);
  await price(false, 7000);
  const cheap = await area("العزيزية", true, "wasit");
  const same = await area("أبو الخصيب", true);
  const refused = await set([cheap, same], false);
  expect(refused.statusCode).toBe(409);
  expect(refused.json().code).toBe("raises_fees");
  expect(refused.json().message).toMatch(/العزيزية$/);
  expect(await zones([cheap, same])).toEqual([true, true]);
  // والعكس خفض
  const far = await area("الصويرة", false, "wasit");
  expect((await set([far], true)).json()).toEqual({ changed: 1 });
});

test("من لا يضع الأسعار لا يغيّرها، ومنطقة لا وجود لها توقف الطلب", async () => {
  const id = await area("الفاو", true);
  for (const cookie of [w.cookies.supervisor, w.cookies.store, w.cookies.witness]) {
    expect((await set([id], false, cookie)).statusCode).toBe(403);
  }
  expect((await set([id, 999_999], false)).statusCode).toBe(404);
  expect((await set([], false)).statusCode).toBe(422);
  expect(await zones([id])).toEqual([true]);
});

test("موظفان معاً بترتيبين مختلفين لا يوقف أحدهما الآخر", async () => {
  const ids = [await area("سفوان", true), await area("الدير", true), await area("الهارثة", true)];
  const answers = await Promise.all([set(ids, false), set([...ids].reverse(), false)]);
  expect(answers.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(answers.map((res) => res.json().changed).sort()).toEqual([0, 3]);
});

test("المشرف يرى أي مناطقه مركز وأيها أطراف، ويرتب مندوبي الأطراف وحدها", async () => {
  const list = (zone = "") =>
    w.must<AreaCouriersList>(
      w.cookies.supervisor,
      "GET",
      `/api/dispatch/areas?branchId=${w.basra.id}${zone}`,
    );
  await set([w.areas.zubair], false);
  const edge = (await list("&zone=outskirts")).items;
  expect(edge.map(({ areaId }) => areaId)).toContain(w.areas.zubair);
  expect(edge.every(({ isCenter }) => !isCenter)).toBe(true);
  expect((await list("&zone=center")).items.every(({ isCenter }) => isCenter)).toBe(true);
  expect((await list()).items.length).toBe(edge.length + (await list("&zone=center")).items.length);
});
