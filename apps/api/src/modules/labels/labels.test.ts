import { randomUUID } from "node:crypto";
import type { OwnShipment, OwnStoreAdded } from "@dahab/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { shipments } from "../../db/schema/index.ts";
import { readLabels } from "./label-data.ts";

let b: BranchWork;
let owner: Device;
const OWNER = "07801111111";

beforeAll(async () => {
  b = await createBranchWork();
  owner = await createMerchantApp(b).join(OWNER);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

const create = (over: object = {}) =>
  owner.must<OwnShipment>("POST", "shipments", {
    ...{ requestId: randomUUID(), storeId: null, reference: null, recipientName: "مريم حسن" },
    ...{ recipientPhone: "07705550121", recipientPhone2: null, governorate: "basra" },
    ...{ areaId: b.areas.ashar, address: "قرب الجامع", codAmount: 45_000, declaredValue: null },
    ...{ pieces: 1, description: null, notes: null, allowOpen: false, ...over },
  });
const isPdf = (res: { statusCode: number; headers: object; rawPayload: Buffer }) =>
  res.statusCode === 200 && res.rawPayload.subarray(0, 5).toString() === "%PDF-";

test("التاجر يطبع كل الجاهز، أو شحنة بعينها، والفرع يطبعها أيضاً", async () => {
  expect((await owner.call("GET", "labels")).statusCode).toBe(409);
  const { number } = await create({ address: '#panic("x") <script> *شارع*' });
  await create();
  expect(isPdf(await owner.call("GET", "labels"))).toBe(true);
  expect((await owner.call("GET", "labels?storeId=999999")).statusCode).toBe(409);
  expect(isPdf(await owner.call("GET", `labels?numbers=${number}`))).toBe(true);
  expect(isPdf(await b.call(b.cookies.admin, "GET", `/api/labels?numbers=${number}`))).toBe(true);
});

test("شحنة تاجر آخر لا تُطبع، ولا رقم من الهاتف على الملصق", async () => {
  const theirs = await b.stored({ merchantId: b.shop2 });
  expect((await owner.call("GET", `labels?numbers=${theirs}`)).statusCode).toBe(404);
  const { number } = await create();
  const [label] = await b.db.asSystem((tx) => readLabels(tx, eq(shipments.number, number), 1));
  expect(label).toMatchObject({ number, storeName: null });
  expect(JSON.stringify(label)).not.toContain("0121");
});

test("الهاتف الثاني يُطبع إذا اختار الفرع ذلك، فلا يثبت بعدها صاحب الشحنة", async () => {
  const { number } = await create({ recipientPhone2: "07705550999" });
  const read = async () => {
    const [label] = await b.db.asSystem((tx) => readLabels(tx, eq(shipments.number, number), 1));
    return label;
  };
  const prints = (labelSecondPhone: number) =>
    b.must(b.cookies.admin, "PUT", "/api/work-rules", {
      ...{ branchId: b.najaf.id, rules: { labelSecondPhone }, daysOff: null },
    });
  const receipt = async (digits: string) =>
    b.app.inject({
      ...{ method: "POST", url: `/api/track/${(await read())?.trackingToken}/receipt` },
      payload: { digits },
    });
  expect((await read())?.secondPhone).toBeNull();
  // الأرقام صحيحة، والإيصال لم يحن بعد
  expect((await receipt("0999")).statusCode).toBe(409);
  await prints(1);
  expect((await read())?.secondPhone).toBe("07705550999");
  expect((await receipt("0999")).json().fields.digits).toContain("لا تطابق");
  expect((await receipt("0121")).statusCode).toBe(409);
  expect(isPdf(await owner.call("GET", `labels?numbers=${number}`))).toBe(true);
  await prints(0);
  expect((await read())?.secondPhone).toBeNull();
});

test("اسم المتجر وقت إنشاء الشحنة ويومها بتوقيت بغداد حتى بعد تغيير اسم المتجر", async () => {
  const name = "فرع المنصور";
  const address = "المنصور";
  const { stores } = await owner.must<OwnStoreAdded>("POST", "stores", { name, address });
  const store = stores.find((one) => one.name === name);
  if (!store) throw new Error("لم يُضف المتجر");
  const { number } = await create({ storeId: store.id });
  await owner.must("PUT", `stores/${store.id}`, { name: "فرع جديد", address, isActive: true });
  await b.owner.query("update shipments set created_at = $2 where number = $1", [
    number,
    "2026-12-31T21:05:00Z",
  ]);
  const [label] = await b.db.asSystem((tx) => readLabels(tx, eq(shipments.number, number), 1));
  expect(label).toMatchObject({ number, storeName: name, createdDay: "2027-01-01" });
});
