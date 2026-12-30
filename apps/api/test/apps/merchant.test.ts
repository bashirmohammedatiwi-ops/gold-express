/** ما يناديه تطبيق التاجر ولم يمر به اختبار قسمه. الجدول كله في docs/phone-apps-api.md */
import { randomUUID } from "node:crypto";
import type {
  Intake,
  MemberUploadLines,
  MerchantRules,
  NewKey,
  OwnCompensationList,
  OwnHandoverWork,
  Upload,
  Webhook,
} from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import { type BranchWork, createBranchWork } from "../branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../merchant-work.ts";

let b: BranchWork;
let m: MerchantWork;

const newKey = async (): Promise<NewKey> => {
  await m.owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  return m.owner.must<NewKey>("POST", "keys", {
    ...{ name: "المتجر", mode: "live", work: "store", powers: [], storeIds: null },
    ...{ addresses: [], code: m.app.codeOf("07801111111") },
  });
};

beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
});
afterAll(() => b.close());

test("شاشة الدخول تعرف من أين يأتي الرمز، قبل أن يدخل أحد", async () => {
  expect(await m.app.device().must("GET", "auth")).toEqual({ from: "message" });
});

test("قواعد المبلغ: صاحب الحساب يقرأ ما حفظه، ولا يراها موظفه", async () => {
  const rules: MerchantRules = { allowOpen: true, allowPartial: false, minPercent: 80 };
  await m.owner.must("PUT", "rules", rules);
  expect(await m.owner.must("GET", "rules")).toEqual(rules);
  const { device } = await m.hire("customer_service");
  expect((await device.call("GET", "rules")).statusCode).toBe(403);
});

test("يغيّر موعد المندوب قبل أن يخرج إليه، ولا يغيّره بعدها", async () => {
  await m.create();
  const place = async () => {
    const { places } = await m.owner.must<OwnHandoverWork>("GET", "handover-work");
    const [first] = places;
    if (!first) throw new Error("nothing to pick up");
    return first;
  };
  const { times } = await place();
  const [first, later] = [times[0], times.at(-1)];
  const time = (one: typeof first) => ({ day: one?.day, part: one?.part });
  await m.owner.must("POST", "pickups", {
    ...{ requestId: randomUUID(), storeId: null, note: null, ...time(first) },
  });
  const { pickup } = await place();
  const move = () => m.owner.call("PUT", `pickups/${pickup?.id}`, time(later));
  expect((await move()).statusCode).toBe(200);
  expect((await place()).pickup?.when).not.toBe(pickup?.when);
  expect((await m.stranger.call("PUT", `pickups/${pickup?.id}`, time(first))).statusCode).toBe(404);

  await b.owner.query("update pickups set status = 'on_way', courier_id = $1, courier_name = 'x'", [
    b.people.najafDriver.id,
  ]);
  expect((await move()).statusCode).toBe(409);
});

test("أسطر الملف صفحة بعد صفحة، وحسب ما ينقصها", async () => {
  const headers = ["رقم الوصل", "الاسم", "الموبايل", "المحافظة", "المنطقة", "العنوان", "المبلغ"];
  const line = (at: number, amount: string) => [
    `L-${at}`,
    "مريم",
    `0770${5_100_000 + at}`,
    "البصرة",
    "العشار",
    "قرب الجامع",
    amount,
  ];
  const rows = [headers, line(1, "45000"), line(2, ""), line(3, "30000")];
  const file = await writeXlsxFile(
    rows.map((cells) => cells.map((value) => ({ value, type: String }))),
  ).toBuffer();
  const sent = await b.app.inject({
    ...{ method: "POST", url: "/api/merchant-app/shipment-uploads?name=x.xlsx", payload: file },
    cookies: m.owner.cookies,
    headers: { "content-type": "application/octet-stream" },
  });
  const { id } = sent.json<Upload>();
  const lines = async (query = "") =>
    (
      await m.owner.must<MemberUploadLines>("GET", `shipment-uploads/${id}/lines${query}`)
    ).items.map((one) => [one.line, one.state]);
  const all = [
    [2, "ready"],
    [3, "refused"],
    [4, "ready"],
  ];
  expect(await lines()).toEqual(all);
  expect(await lines("?state=refused")).toEqual([all[1]]);
  expect(await lines("?cursor=3")).toEqual([all[2]]);
  expect((await m.stranger.call("GET", `shipment-uploads/${id}/lines`)).statusCode).toBe(404);
});

test("تعويضاته في قائمة، وليس فيها ما لغيره", async () => {
  const number = await b.stored();
  await b.owner.query(
    `with file as (insert into cases (kind, value, note, shipment_id, branch_id)
       select 'lost', 0, 'x', id, $2 from shipments where number = $1 returning id, shipment_id)
     insert into compensations (case_id, shipment_id, merchant_id, merchant_name, branch_id, amount,
       reason, basis, note, needed_scope, needed_people)
     select id, shipment_id, $3, 'x', $2, 45000, 'lost', 'declared', 'x', 'branch', 1 from file`,
    [number, b.najaf.id, b.shop],
  );
  const list = await m.owner.must<OwnCompensationList>("GET", "compensations");
  // لا يعرف مبلغاً لم نوافق عليه بعد
  expect(list.items).toMatchObject([{ number, state: "counting", amount: null }]);
  expect(await m.stranger.must("GET", "compensations")).toEqual({ items: [], nextCursor: null });
});

test("يحذف عنوان الإشعارات من مفتاحه، فلا يبقى له عنوان ولا سر", async () => {
  const { key } = await newKey();
  const path = `keys/${key.id}/webhook`;
  await m.owner.must("PUT", path, { url: "http://localhost:9/hook" });
  expect(await m.owner.must<Webhook>("GET", path)).toMatchObject({
    url: "http://localhost:9/hook",
  });
  await m.owner.must("POST", `${path}/remove`);
  expect(await m.owner.must("GET", path)).toBeNull();
});

test("«أعد المحاولة» في رابط الطلبات: لا تعمل والمفتاح متوقف، وتكمل ما بقي بعد أن يعمل", async () => {
  const { key } = await newKey();
  const path = `keys/${key.id}/intake`;
  const { url } = await m.owner.must<{ url: string }>("POST", path);
  const order = { no: "77", tel: "07706000077", city: "البصرة", at: "العشار", total: "30000" };
  const post = () => b.app.inject({ method: "POST", url: new URL(url).pathname, payload: order });
  await post();
  const fields = [
    ...[
      { field: "phone", path: "tel" },
      { field: "province", path: "city" },
    ],
    ...[
      { field: "address", path: "at" },
      { field: "amount", path: "total" },
    ],
    { field: "reference", path: "no" },
  ];
  await b.owner.query("update merchant_keys set paused_at = now() where member_id = $1", [key.id]);
  expect((await m.owner.call("POST", `${path}/retry`)).json().code).toBe("key_paused");
  await b.owner.query("update merchant_keys set paused_at = null where member_id = $1", [key.id]);
  await m.owner.must("PUT", path, { fields, inThousands: false });
  const after = await m.owner.must<Intake>("POST", `${path}/retry`);
  expect(after).toMatchObject({ created: 1, waiting: 0 });
});
