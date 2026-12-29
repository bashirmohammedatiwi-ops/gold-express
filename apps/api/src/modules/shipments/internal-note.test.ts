/** الملاحظة الداخلية: يكتبها المكتب ويقرؤها، ولا تصل إلى غيره */
import type { OwnShipment, Shipment } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { actorOf } from "../../../test/world.ts";
import { shipmentNotes, shipments } from "../../db/schema/index.ts";
import { readLabels } from "../labels/label-data.ts";

const SECRET = "تاجر يغيّر المبلغ بعد التسليم";
let w: BranchWork;
beforeAll(async () => {
  w = await createBranchWork();
});
afterAll(async () => {
  vi.restoreAllMocks();
  await w.close();
});

const write = (cookie: string, number: string, note: string | null) =>
  w.call(cookie, "PUT", `/api/shipments/${number}/note`, { note });
const read = (cookie: string, number: string) =>
  w.must<Shipment>(cookie, "GET", `/api/shipments/${number}`);

test("تُكتب عند الإضافة وبعدها، وتُمحى، وكل تغيير في السجل", async () => {
  const number = await w.create({ internalNote: SECRET });
  expect((await read(w.cookies.najafStore, number)).internalNote).toBe(SECRET);
  expect((await write(w.cookies.najafStore, number, "اتصل قبل الخروج")).statusCode).toBe(200);
  // الإرسال مرتين لا يكتب سطرين في السجل
  expect((await write(w.cookies.najafStore, number, "اتصل قبل الخروج")).statusCode).toBe(200);
  expect((await write(w.cookies.najafStore, number, "")).statusCode).toBe(200);
  expect((await read(w.cookies.najafStore, number)).internalNote).toBeNull();
  const { rows } = await w.owner.query(
    `select before, after from audit_log where action = 'shipment.note_changed' and entity_id = $1
     order by id`,
    [number],
  );
  expect(rows).toEqual([
    { before: { note: SECRET }, after: { note: "اتصل قبل الخروج" } },
    { before: { note: "اتصل قبل الخروج" }, after: { note: null } },
  ]);
});

test("لا يكتبها من ليس عمله، ولا فرع لا يرى الشحنة", async () => {
  const number = await w.create();
  expect((await write(w.cookies.witness, number, "شيء")).statusCode).toBe(403);
  expect((await write(w.cookies.mosulManager, number, "شيء")).statusCode).toBe(404);
  expect((await write(w.cookies.courier, number, "شيء")).statusCode).toBe(403);
});

test("لا تصل إلى التاجر ولا المندوب ولا الزبون ولا الملصق", async () => {
  const number = await w.stored({ internalNote: SECRET });
  const owner = await createMerchantApp(w).join("07801111111");
  const own = await owner.must<OwnShipment>("GET", `shipments/${number}`);
  expect(JSON.stringify(own)).not.toContain(SECRET);
  await w.goOut(w.people.courier, number);
  const mine = await w.call(w.cookies.courier, "GET", "/api/courier-app/work");
  expect(mine.body).not.toContain(SECRET);
  const { rows } = await w.owner.query(
    "select id, tracking_token from shipments where number = $1",
    [number],
  );
  const page = await w.app.inject({ url: `/api/track/${rows[0].tracking_token}` });
  expect(page.statusCode).toBe(200);
  expect(page.body).not.toContain(SECRET);
  // القاعدة نفسها تحجبها: التاجر والمندوب والزبون
  const here = { branchId: w.basra.id, branchRegionId: w.south.id };
  const seen = async (role: string) => {
    const actor = actorOf(role, w.people.courier.id, here);
    return (await w.db.asActor(actor, (tx) => tx.select().from(shipmentNotes))).length;
  };
  expect(await seen("courier")).toBe(0);
  expect(await seen("operations")).toBeGreaterThan(0);
  const labels = await w.db.asSystem((tx) => readLabels(tx, eq(shipments.number, number), 1));
  expect(JSON.stringify(labels)).not.toContain(SECRET);
});
