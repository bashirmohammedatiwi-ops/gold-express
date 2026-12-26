/** ملصقات ليلة النقل: قبل الموافقة، لمن مسح القطعة، وتبقى صحيحة بعدها */
import { afterAll, beforeAll, expect, test } from "vitest";
import { createNight, type Night, SHOPS } from "../../../test/opening-night.ts";
import { actorOf } from "../../../test/world.ts";
import { openingLabels } from "./opening-labels.ts";

let n: Night;
beforeAll(async () => {
  n = await createNight();
  // حسابات التجار من دفعة حُذفت بعدها
  const id = await n.start();
  await n.upload(id, "merchants", SHOPS);
  await n.b.must(n.cookies.manager, "POST", `/api/openings/${id}/merchants`);
  await n.b.must(n.cookies.accountant, "DELETE", `/api/openings/${id}`);
});
afterAll(() => n.b.close());

const parcel = { merchant: "101", cash: 60_000 };
const print = (numbers: string[], by = n.cookies.store) =>
  n.b.call(by, "GET", `/api/opening-labels?numbers=${numbers.join(",")}`);
const contents = (numbers: string[]) =>
  openingLabels(
    n.b.db,
    actorOf("operations", n.people.store.id, { branchId: n.branchId }),
    numbers,
  );

test("القطعة الممسوحة وحدها يُطبع ملصقها، بترتيب المسح، ويبقى بعد الموافقة", async () => {
  const shipments = ["L-1", "L-2", "L-3"].map((oldNumber) => ({ ...parcel, oldNumber }));
  const id = await n.prepare({ dues: [], shipments, scanned: ["L-2"] });
  const second = String((await n.scan("L-2")).number);
  const first = String((await n.scan("L-1")).number);

  expect((await print([second, first])).headers["content-type"]).toBe("application/pdf");
  const labels = await contents([second, first]);
  expect(labels).toMatchObject([
    { number: second, notes: "رقمها القديم L-2", codAmount: 60_000, areaName: "العشار" },
    { number: first, notes: "رقمها القديم L-1", merchantName: "تاجر أ", destinationCode: "BSR" },
  ]);

  // التي لم تُمسح لا يُطبع ملصقها، ولا يطبع فرع آخر ما ليس عنده
  const { rows } = await n.b.owner.query(
    "select number from opening_rows where opening_id = $1 and old_number = 'L-3'",
    [id],
  );
  expect((await print([rows[0].number])).statusCode).toBe(404);
  expect((await print([first], n.b.cookies.najafStore)).statusCode).toBe(404);
  expect((await print([first], n.cookies.accountant)).statusCode).toBe(403);

  // رفع الملف ثانية بمنطقة خاطئة لا يغيّر الرقم ولا الرابط، ولا يوقف الطباعة
  const wrong = shipments.map((one) => ({ ...one, area: "لا أحد يعرفها" }));
  await n.upload(id, "shipments", wrong);
  const [again] = await contents([first]);
  expect(again).toMatchObject({ number: first, areaName: null, destinationCode: null });
  expect(again?.trackingToken).toBe(labels[1]?.trackingToken);

  await n.upload(id, "shipments", shipments);
  await n.scan("L-3");
  await n.agree(id, { merchants: 0, held: 0 });
  await n.sign(id);
  await n.approve(id);
  const entered = await n.b.owner.query("select tracking_token from shipments where number = $1", [
    first,
  ]);
  expect(entered.rows[0].tracking_token).toBe(again?.trackingToken);
  expect((await print([first])).statusCode).toBe(409);
});
