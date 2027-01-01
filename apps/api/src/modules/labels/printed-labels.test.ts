import { LABEL_PAPERS, type Shipment, type ShipmentList, type WaitingLabels } from "@dahab/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

const mark = (numbers: string[], by = b.cookies.admin) =>
  b.call(by, "POST", "/api/labels/printed", { numbers });
const waiting = async (numbers: string[]) => {
  const url = `/api/labels/waiting?numbers=${numbers}`;
  return (await b.must<WaitingLabels>(b.cookies.admin, "GET", url)).numbers;
};
const ownWaiting = async (numbers: string[]) =>
  (await m.owner.must<WaitingLabels>("GET", `labels/waiting?numbers=${numbers}`)).numbers;
const withoutLabel = async () =>
  (await b.must<ShipmentList>(b.cookies.admin, "GET", "/api/shipments?unprinted=true")).items.map(
    ({ number }) => number,
  );
const labelOf = async (number: string) =>
  (await b.must<Shipment>(b.cookies.admin, "GET", `/api/shipments/${number}`)).isLabelPrinted;

test("ما طبعه موظفنا دفعة يراه التاجر مطبوعاً، ويخرج من «بلا ملصق» عندنا وعنده", async () => {
  const numbers = [await m.create(), await m.create()];
  const [first = "", second = ""] = numbers;
  // فتح الملف بأي ورق لا يعني أنه خرج من الطابعة
  for (const paper of LABEL_PAPERS) {
    const url = `/api/labels?numbers=${numbers}&paper=${paper}`;
    expect((await b.call(b.cookies.admin, "GET", url)).statusCode).toBe(200);
  }
  expect(await withoutLabel()).toEqual(expect.arrayContaining(numbers));
  expect(await waiting(numbers)).toEqual(numbers);
  expect(await labelOf(first)).toBe(false);

  expect((await mark(numbers)).statusCode).toBe(200);
  expect((await m.open(first)).isPrinted).toBe(true);
  expect(await labelOf(first)).toBe(true);
  expect(await m.numbers("mark=unprinted")).not.toEqual(expect.arrayContaining([first]));
  expect(await withoutLabel()).not.toEqual(expect.arrayContaining([second]));
  // من يطبعها ثانية لا يُسأل، والضغطة الثانية لا تُسجل
  expect(await waiting(numbers)).toEqual([]);
  expect(await ownWaiting(numbers)).toEqual([]);
  expect((await mark(numbers)).statusCode).toBe(200);
  expect(await m.logged("shipment.labels_printed")).toBe(1);
});

test("ما سجّله التاجر يراه الموظف، وما تغيّر على ملصقه يعود بلا ملصق", async () => {
  const number = await m.create();
  await m.owner.must("POST", "labels/printed", { numbers: [number] });
  expect(await labelOf(number)).toBe(true);
  await b.must(b.cookies.admin, "PATCH", `/api/shipments/${number}`, { address: "خلف المدرسة" });
  expect(await labelOf(number)).toBe(false);
  expect(await withoutLabel()).toContain(number);
});

test("ما أبقاه التاجر عنده يُسأل عن ملصقه، وما استلمناه لا شأن لملصقه", async () => {
  const [held, gone] = [await m.create(), await m.create()];
  await m.owner.must("POST", "hold-back", { numbers: [held], isHeldBack: true });
  await m.put(gone, "status = 'picked_up'");
  expect(await waiting([held, gone])).toEqual([held]);
  expect(await ownWaiting([held, gone])).toEqual([held]);
  expect(await withoutLabel()).not.toEqual(expect.arrayContaining([held]));
  expect((await mark([held, gone])).statusCode).toBe(200);
  expect((await m.open(held)).isPrinted).toBe(true);
  expect(await labelOf(gone)).toBeNull();
});

test("شحنة فرع آخر لا تُسجل ولا يُعرف حالها، ومن يقرأ وحده لا يسجل", async () => {
  const [number, other] = [await m.create(), await m.create()];
  await b.owner.query("update shipments set destination_branch_id = $1 where number = $2", [
    b.najaf.id,
    other,
  ]);
  const far = b.cookies.mosulManager;
  expect((await mark([number, other], far)).statusCode).toBe(404);
  const asked = await b.must<WaitingLabels>(far, "GET", `/api/labels/waiting?numbers=${other}`);
  expect(asked.numbers).toEqual([]);
  const reader = await b.signIn(await b.addPerson("executive", "company"));
  expect((await mark([number], reader)).statusCode).toBe(403);
  expect(await labelOf(number)).toBe(false);
});
