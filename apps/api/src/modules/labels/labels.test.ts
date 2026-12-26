import { randomUUID } from "node:crypto";
import type { OwnShipment } from "@dahab/shared";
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
  expect(label).toMatchObject({ number });
  expect(JSON.stringify(label)).not.toContain("0121");
});
