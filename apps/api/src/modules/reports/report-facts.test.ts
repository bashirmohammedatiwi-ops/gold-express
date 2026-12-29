import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { deliverBy } from "../../../test/money.ts";
import { actorOf } from "../../../test/world.ts";

let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(() => w.close());

const rows = async <Row extends object>(text: string, values: unknown[] = []): Promise<Row[]> =>
  (await w.owner.query<Row>(text, values)).rows;
const sources = () =>
  rows<{ source: string; is_staff: boolean; n: number }>(
    `select source, user_id is not null as is_staff, count(*)::int as n
     from shipment_entries group by 1, 2 order by 1`,
  );
/** زيارات المندوبين في الفرع، وأيام الفرع نفسها: يجب أن تتطابقا دائماً */
const visits = async () => {
  const [mine] = await rows<{ delivered: number; failed: number }>(
    "select coalesce(sum(delivered), 0)::int as delivered, coalesce(sum(failed), 0)::int as failed from courier_visits",
  );
  const [branch] = await rows<{ delivered: number; failed: number }>(
    "select sum(delivered)::int as delivered, sum(failed)::int as failed from branch_days",
  );
  expect(mine).toEqual(branch);
  return mine;
};

test("كل شحنة لها سطر دخول واحد: من موظفنا، أو من تطبيق التاجر، أو جزء رجع", async () => {
  const app = createMerchantApp(w);
  const owner = await app.join("07801111111");
  await owner.must("POST", "shipments", {
    requestId: crypto.randomUUID(),
    ...{ storeId: null, reference: null, recipientName: "أم علي", recipientPhone: "07709998877" },
    ...{ recipientPhone2: null, governorate: "basra", areaId: w.areas.ashar, address: "قرب السوق" },
    ...{ codAmount: 20_000, declaredValue: null, pieces: 1, description: null, notes: null },
    allowOpen: false,
  });
  await w.create();
  expect(await sources()).toEqual([
    { source: "app", is_staff: false, n: 1 },
    { source: "staff", is_staff: true, n: 1 },
  ]);
});

test("فشلت ثم سُلّمت في الزيارة نفسها: تسليم وحده. وإلغاء التسليم ينقصه", async () => {
  const number = await w.stored();
  await w.goOut(w.people.courier, number);
  await w.accept(w.people.courier);
  await w.mustAct(w.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
  expect(await visits()).toEqual({ delivered: 0, failed: 1 });
  await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
  expect(await visits()).toEqual({ delivered: 1, failed: 0 });
  await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "ضغط بالغلط" });
  expect(await visits()).toEqual({ delivered: 0, failed: 0 });
  await deliverBy(w, w.people.courier2, w.cookies.courier2, await w.stored(), 50_000);
  expect(await visits()).toEqual({ delivered: 1, failed: 0 });
});

test("القاعدة نفسها لا تعطي فرعاً آخر ولا مندوباً شيئاً من جداول التقارير", async () => {
  const seen = async (role: string, branchId: number) => {
    const actor = actorOf(role, w.people.courier.id, { branchId });
    return w.db.asActor(actor, async (tx) => {
      const count = async (table: string) =>
        Number((await tx.execute<{ n: string }>(`select count(*) as n from ${table}`)).rows[0]?.n);
      return [
        await count("shipment_facts"),
        await count("shipment_entries"),
        await count("entry_facts"),
        await count("courier_visits"),
      ];
    });
  };
  const [facts, entries, entered, visited] = await seen("branch_manager", w.basra.id);
  expect(facts).toBeGreaterThan(0);
  // من يرى الشحنة يعرف مصدرها، وأُدخلت في النجف فهي مما أدخله النجف لا البصرة
  expect(entries).toBe(facts);
  expect(entered).toBe(0);
  expect(visited).toBeGreaterThan(0);
  expect(await seen("branch_manager", w.mosul.id)).toEqual([0, 0, 0, 0]);
  expect(await seen("courier", w.basra.id)).toEqual([0, 0, 0, 0]);
});
