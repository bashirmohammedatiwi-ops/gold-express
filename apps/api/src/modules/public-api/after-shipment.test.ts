import { randomUUID } from "node:crypto";
import type {
  ApiApprovals,
  ApiBalance,
  ApiCasePage,
  ApiCases,
  ApiErrorBody,
  ApiPickup,
  ApiPickupPlaces,
  ApiShipment,
  ApiStatement,
  ApiStatementLines,
  ApiStatements,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type ApiWorld, createApiWorld } from "../../../test/api-world.ts";
import type { BranchWork } from "../../../test/branch-work.ts";
import { deliverAndCount } from "../../../test/money.ts";
import { newPhoto } from "../../../test/photo.ts";

let a: ApiWorld;
let b: BranchWork;
let live: string;
const call = <T>(method: "GET" | "POST", path: string, payload?: object, key = live) =>
  a.call<T>(method, path, payload, key);
const codeOf = async (...args: Parameters<typeof call>) => {
  const { status, body } = await call<ApiErrorBody>(...args);
  return `${status} ${body.error.code}`;
};

beforeAll(async () => {
  a = await createApiWorld();
  ({ b } = a);
  live = (await a.newKey()).secret;
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

test("التجريبي لا يحرك عملاً حقيقياً ولا يقرؤه", async () => {
  const { secret } = await a.newKey({ mode: "test" });
  for (const path of ["pickups", "cases"]) {
    expect(await codeOf("GET", path, undefined, secret)).toBe("403 live_key_only");
  }
  expect(await codeOf("POST", "pickups", {}, secret)).toBe("403 live_key_only");
  // وما لم يُفتح للمفتاح مغلق، ولو كان حقيقياً
  for (const path of ["statements", "balance", "approvals"]) {
    expect(await codeOf("GET", path)).toBe("403 key_not_allowed");
  }
});

test("المحاسبة تقرأ الكشف وأسطره برقم الطلب، ولا ترى زبوناً", async () => {
  await deliverAndCount(b, b.people.courier, 0);
  const { rows } = await b.owner.query<{ number: string }>(
    "update shipments set reference = 'PAID-1' where status = 'delivered' returning number",
  );
  const number = rows[0]?.number ?? "";
  const { secret } = await a.newKey({ work: "accounts" });
  const read = <T>(path: string) => call<T>("GET", path, undefined, secret);

  const { body: balance } = await read<ApiBalance>("balance");
  expect(balance.available).toBeGreaterThan(0);
  const wanted = { requestId: randomUUID(), amount: null, method: "at_branch" };
  await a.owner.must("POST", "payouts", wanted);
  const [statement] = (await read<ApiStatements>("statements")).body.items;
  expect(statement).toMatchObject({ status: "requested", amount: balance.available, lines: 1 });
  expect((await read<ApiStatement>(`statements/${statement?.id}`)).body).toEqual(statement);
  const lines = await read<ApiStatementLines>(`statements/${statement?.id}/lines`);
  expect(lines.body.items).toMatchObject([{ number, reference: "PAID-1", collected: 50_000 }]);
  expect(lines.res.body).not.toContain("أم حسين");

  expect((await read("statements/999999/lines")).status).toBe(404);
  expect((await read(`shipments/${number}`)).status).toBe(403);
});

describe("المندوب", () => {
  test("أقرب موعد إذا لم يُحدد، والطلب الثاني يعود بالأول", async () => {
    const [one, two] = await Promise.all([1, 2].map(() => call<ApiPickup>("POST", "pickups", {})));
    expect([one?.status, two?.status].sort()).toEqual([200, 201]);
    expect(one?.body.id).toBe(two?.body.id);
    const { body } = await call<ApiPickupPlaces>("GET", "pickups");
    const [place] = body.items;
    expect(place?.pickup).toEqual(one?.body);
    expect(place?.times[0]).toEqual({ day: one?.body.day, part: one?.body.part });
    expect(one?.body).toMatchObject({ status: "waiting", is_late: false, missed_text: null });
  });

  test("موعد مضى يُرفض باسم حقله", async () => {
    await b.owner.query("update pickups set status = 'cancelled', ended_at = now()");
    const time = { day: "2020-01-01", part: "morning" };
    const { status, body } = await call<ApiErrorBody>("POST", "pickups", { time });
    expect([status, body.error.code, body.error.fields[0]?.field]).toEqual([
      422,
      "pickup_time_gone",
      "time",
    ]);
  });
});

const photo = async (): Promise<number> => {
  const res = await b.app.inject({
    ...{ method: "POST", url: "/v1/photos", payload: await newPhoto() },
    headers: { authorization: `Bearer ${live}`, "content-type": "image/jpeg" },
  });
  expect(res.statusCode).toBe(201);
  return res.json<{ id: number }>().id;
};

describe("القضايا", () => {
  test("متأخرة: تُفتح مرة، ويُقرأ ردنا", async () => {
    const number = await b.stored({ reference: "LATE-1" });
    const report = { number, problem: "late", text: "الزبونة تسأل" };
    const first = await call<ApiCasePage>("POST", "cases", report);
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ number, reference: "LATE-1", status: "open" });
    const again = await call<ApiCasePage>("POST", "cases", report);
    expect([again.status, again.body.id]).toEqual([200, first.body.id]);

    const list = await call<ApiCases>("GET", `cases?number=${number}`);
    expect(list.body.items.map(({ id }) => id)).toEqual([first.body.id]);
    const { messages } = (await call<ApiCasePage>("GET", `cases/${first.body.id}`)).body;
    expect(messages).toMatchObject([{ from: "merchant", text: "ضاعت أو تأخرت: الزبونة تسأل" }]);
  });

  test("تالفة: لا تُفتح بلا صورتين، وتصير قضية", async () => {
    const number = await b.stored();
    const damaged = { number, problem: "damaged" };
    expect(await codeOf("POST", "cases", damaged)).toBe("422 photos_needed");
    const photo_ids = [await photo(), await photo()];
    const { status, body } = await call<ApiCasePage>("POST", "cases", { ...damaged, photo_ids });
    expect([status, body.status, body.compensations]).toEqual([201, "in_case", []]);
    // الصور نفسها لا تثبت ضرر شحنة أخرى
    const other = { number: await b.stored(), problem: "damaged", photo_ids };
    expect(await codeOf("POST", "cases", other)).toBe("422 photos_needed");
  });

  test("ما لا يُبلَّغ عنه، وما ليس له", async () => {
    const fresh = (await call<ApiShipment>("POST", "shipments", a.order())).body.number;
    const late = { problem: "late" };
    expect(await codeOf("POST", "cases", { ...late, number: fresh })).toBe("409 not_with_us");
    expect(await codeOf("POST", "cases", { ...late, number: "BAS-000000" })).toBe(
      "422 unknown_shipment",
    );
    // الشكوى على شخص يكتبها صاحبها من تطبيقه
    expect(await codeOf("POST", "cases", { problem: "person", number: fresh })).toBe("422 invalid");
    expect(await codeOf("GET", "cases/999999")).toBe("404 not_found");
    expect(await codeOf("POST", "photos", { photo: "x" })).toBe("415 not_a_photo");
  });

  test("ما كتبه صاحب الحساب عن ماله لا يصل إلى مفتاح المتجر", async () => {
    const person = {
      ...{ requestId: randomUUID(), problem: "person", number: null, payoutId: null },
      ...{ isCourier: false, text: "موظف في المخزن أساء الكلام", photoIds: [] },
    };
    const { ticket } = await a.owner.must<{ ticket: { id: number } }>("POST", "tickets", person);
    expect(await codeOf("GET", `cases/${ticket.id}`)).toBe("404 not_found");
  });
});

describe("المبلغ الذي ينتظر الجواب", () => {
  const asked = async (amount: number): Promise<string> => {
    const number = await b.stored({ codAmount: 45_000 });
    // الأول أقفل يومه في اختبار الكشف
    await b.goOut(b.people.courier2, number);
    await b.accept(b.people.courier2);
    const support = await b.signIn(
      await b.addPerson("support", "branch", { branchId: b.basra.id }),
    );
    await b.must(support, "POST", `/api/shipments/${number}/amounts`, {
      ...{ requestId: randomUUID(), amount, reason: "agreed_less", note: null },
    });
    return number;
  };
  const waiting = async (number: string, key: string) =>
    (await call<ApiApprovals>("GET", "approvals", undefined, key)).body.items.find(
      (one) => one.number === number,
    );

  test("يوافق ضمن حده، ومرة واحدة", async () => {
    const { secret } = await a.newKey({ powers: ["amount.approve"] });
    const number = await asked(40_000);
    const ask = await waiting(number, secret);
    expect(ask).toMatchObject({ cod_amount: 45_000, new_amount: 40_000, over_limit: false });
    const yes = { answer: "approve" };
    const path = `approvals/${ask?.id}`;
    const { status, body } = await call<ApiShipment>("POST", path, yes, secret);
    expect([status, body.cod_amount]).toEqual([200, 40_000]);
    expect(await codeOf("POST", path, yes, secret)).toBe("409 already_answered");
    expect(await codeOf("POST", path, yes)).toBe("403 key_not_allowed");
  });

  test("ما فوق حده عند صاحب الحساب من أوله، وما دونه يرسله إليه", async () => {
    const { secret } = await a.newKey({ powers: ["amount.approve"] });
    const reply = (id: number | undefined, answer: string) =>
      call<ApiErrorBody & ApiShipment>("POST", `approvals/${id}`, { answer }, secret);
    const big = await asked(20_000);
    expect(await waiting(big, secret)).toBeUndefined();
    const { rows } = await b.owner.query<{ id: number }>(
      "select id from amount_requests order by id desc limit 1",
    );
    expect((await reply(rows[0]?.id, "approve")).body.error.code).toBe("at_owner");

    const small = await waiting(await asked(40_000), secret);
    const sent = await reply(small?.id, "to_owner");
    expect([sent.status, sent.body.cod_amount]).toEqual([200, 45_000]);
    expect((await reply(small?.id, "refuse")).body.error.code).toBe("at_owner");
  });
});

test("مفتاح متجر لا يقرأ قضية غيره ولا يطلب مندوباً إليه", async () => {
  const store = async (name: string) =>
    (
      await b.must<{ id: number }>(b.cookies.admin, "POST", `/api/merchants/${b.shop}/stores`, {
        ...{ name, branchId: b.najaf.id, address: null },
      })
    ).id;
  const [one, two] = [await store("الكرادة"), await store("المنصور")];
  const { secret } = await a.newKey({ storeIds: [two] });
  const number = await b.stored({ storeId: one });
  const { body } = await call<ApiCasePage>("POST", "cases", { number, problem: "late" });
  expect(await codeOf("GET", `cases/${body.id}`, undefined, secret)).toBe("404 not_found");
  expect((await call<ApiCases>("GET", "cases", undefined, secret)).body.items).toEqual([]);

  expect(await codeOf("POST", "pickups", { store_id: one }, secret)).toBe("422 unknown_store");
  const his = await call<ApiPickup>("POST", "pickups", {}, secret);
  expect(his.body.store_id).toBe(two);
  expect(await codeOf("POST", "pickups", {})).toBe("422 store_required");
});
