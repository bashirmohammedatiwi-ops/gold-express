import type { BranchAlert, KeyList, MerchantKey, NewKey } from "@dahab/shared";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { comesFrom, keyOwner } from "./key-auth.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let owner: Device;
const OWNER = "07801111111";

const body = (over: object = {}) => ({
  ...{ name: "المتجر", mode: "test", work: "store", powers: [], storeIds: null, addresses: [] },
  ...over,
});
const freshCode = async () => {
  await owner.must("POST", "owner-code");
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  return app.codeOf(OWNER);
};
const create = (over: object = {}) => owner.must<NewKey>("POST", "keys", body(over));
const createLive = async (over: object = {}) =>
  create({ mode: "live", code: await freshCode(), ...over });
const open = (secret: string, ip = "203.0.113.9") => keyOwner(b.db, secret, ip);
const list = async (): Promise<MerchantKey[]> => (await owner.must<KeyList>("GET", "keys")).keys;

beforeAll(async () => {
  b = await createBranchWork();
  app = createMerchantApp(b);
  owner = await app.join(OWNER);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

test("المفتاح التجريبي بضغطة، ويظهر كاملاً مرة واحدة ولا يُحفظ", async () => {
  const { key, secret } = await create();
  expect(secret).toMatch(/^dahab_test_/);
  expect(secret.endsWith(key.tail)).toBe(true);
  expect(JSON.stringify(await list())).not.toContain(secret);
  const { rows } = await b.owner.query("select merchant_keys::text as row from merchant_keys");
  expect(JSON.stringify(rows)).not.toContain(secret);

  const { mode, member } = await open(secret);
  expect(mode).toBe("test");
  // لا يرى إلا ما أنشأه، ولا ينشئ في الشحنات الحقيقية: فلا يرى منها شيئاً
  expect(member).toMatchObject({ onlyOwn: true, job: "store_manager", fullName: "مفتاح المتجر" });
});

test("الحقيقي يحتاج رمزاً جديداً، والرمز لمفتاح واحد", async () => {
  const live = body({ mode: "live" });
  expect((await owner.call("POST", "keys", live)).json().code).toBe("code_needed");
  expect((await owner.call("POST", "keys", { ...live, code: "000000" })).statusCode).toBe(422);
  const code = await freshCode();
  const { secret } = await owner.must<NewKey>("POST", "keys", { ...live, code });
  expect((await open(secret)).member).toMatchObject({ onlyOwn: false, allStores: true });
  expect((await owner.call("POST", "keys", { ...live, code })).statusCode).toBe(422);
});

test("ليس له أكثر من عمله: الموافقة مغلقة حتى تُفتح، والمال للحساب كله", async () => {
  const { secret } = await createLive();
  expect((await open(secret)).member.powers).toEqual(["fee.read", "claims.open"]);
  const refused = async (over: object) =>
    (await owner.call("POST", "keys", body(over))).json().fields;
  expect(await refused({ work: "view", powers: ["amount.approve"] })).toHaveProperty("powers");
  expect(await refused({ powers: ["money.use"], storeIds: [1] })).toHaveProperty("storeIds");
  expect(await refused({ storeIds: [999_999] })).toHaveProperty("storeIds");
  expect(await refused({ addresses: ["كل السيرفرات"] })).toHaveProperty("addresses.0");
  const wide = await createLive({ powers: ["amount.approve"] });
  const { member } = await open(wide.secret);
  expect(member.powers).toContain("amount.approve");
  expect(member.discountPerShipment).toBe(10_000);
});

test("عند التبديل يعمل الاثنان يوماً، ثم الجديد وحده", async () => {
  const first = await createLive();
  const code = await freshCode();
  const second = await owner.must<NewKey>("POST", `keys/${first.key.id}/replace`, { code });
  expect(second.key.id).toBe(first.key.id);
  expect(second.key.oldWorksUntil).not.toBeNull();
  for (const { secret } of [first, second]) {
    expect((await open(secret)).member.id).toBe(first.key.id);
  }
  await b.owner.query("update merchant_keys set old_ends_at = now() where member_id = $1", [
    first.key.id,
  ]);
  await expect(open(first.secret)).rejects.toMatchObject({ code: "bad_key" });
  await open(second.secret);
});

test("مفتاح عرفه غيره ينتهي لحظة تبديله، والقديم بعد تبديل عادي يُنهى باليد", async () => {
  const first = await createLive();
  const replace = (code: string, isExposed: boolean) =>
    owner.must<NewKey>("POST", `keys/${first.key.id}/replace`, { code, isExposed });
  const second = await replace(await freshCode(), true);
  expect(second.key.oldWorksUntil).toBeNull();
  await expect(open(first.secret)).rejects.toMatchObject({ code: "bad_key" });
  const third = await replace(await freshCode(), false);
  await open(second.secret);
  await owner.must("POST", `keys/${first.key.id}/end-old`);
  await expect(open(second.secret)).rejects.toMatchObject({ code: "bad_key" });
  await open(third.secret);
});

test("الإيقاف فوري، ويبقى في سجل الفريق", async () => {
  const { key, secret } = await create({ name: "قديم" });
  await owner.must("POST", `keys/${key.id}/stop`);
  await expect(open(secret)).rejects.toMatchObject({ status: 401, code: "bad_key" });
  expect((await list()).map(({ id }) => id)).not.toContain(key.id);
  expect((await owner.call("POST", `keys/${key.id}/replace`, {})).statusCode).toBe(404);
  const { items } = await owner.must<{ items: { action: string; entityLabel: string }[] }>(
    "GET",
    "team-log",
  );
  expect(items[0]).toMatchObject({ action: "key.stopped", entityLabel: "قديم" });
});

test("يعمل من سيرفراته وحدها، ويقف مؤقتاً حتى يعيده صاحبه", async () => {
  const { key, secret } = await create({ addresses: ["203.0.113.0/24"] });
  await open(secret);
  await expect(open(secret, "198.51.100.7")).rejects.toMatchObject({ code: "address_not_allowed" });
  await b.owner.query("update merchant_keys set paused_at = now() where member_id = $1", [key.id]);
  await expect(open(secret)).rejects.toMatchObject({ code: "key_paused" });
  await owner.must("POST", `keys/${key.id}/resume`);
  await open(secret);
});

test("العنوان داخل مجموعة أو وحده، وIPv4 المكتوب داخل IPv6", () => {
  expect(comesFrom("::ffff:203.0.113.9", ["203.0.113.9"])).toBe(true);
  expect(comesFrom("2001:db8::7", ["2001:db8::/32", "203.0.113.9"])).toBe(true);
  expect(comesFrom("203.0.114.9", ["203.0.113.0/24"])).toBe(false);
  expect(comesFrom("198.51.100.7", [])).toBe(true);
});

test("حد الدقيقة للحساب كله، لا لكل مفتاح", async () => {
  const [one, two] = [await create({ name: "أول" }), await create({ name: "ثانٍ" })];
  await open(one.secret);
  await b.owner.query("update rate_counters set hits = 119 where user_id::text like '00000000-%'");
  await open(one.secret);
  await expect(open(two.secret)).rejects.toMatchObject({ status: 429 });
  await b.owner.query("delete from rate_counters");
});

test("لصاحب الحساب وحده، ولا تظهر المفاتيح موظفين ولا تُحسب منهم", async () => {
  await owner.must("POST", "team", {
    ...{ fullName: "مدير متجر", phone: "07825550001", job: "store_manager" },
    ...{ storeIds: [], onlyOwn: false, code: await freshCode() },
  });
  const manager = await app.join("07825550001");
  expect((await manager.call("GET", "keys")).statusCode).toBe(403);
  const { members } = await owner.must<{ members: { fullName: string }[] }>("GET", "team");
  expect(members.map(({ fullName }) => fullName)).not.toContain("مفتاح المتجر");
  expect(members).toHaveLength(2);
});

test("عندنا: يراها من يرى التاجر، ويوقفها الدعم، ويُنبَّه الفرع لما توقف", async () => {
  const { key, secret } = await createLive({ name: "نظام المخزن" });
  const { rows } = await b.owner.query<{ id: number; branch_id: number }>(
    `select m.id, m.branch_id from merchants m join merchant_keys k on k.merchant_id = m.id
     where k.member_id = $1`,
    [key.id],
  );
  const { id = 0, branch_id: branchId = 0 } = rows[0] ?? {};
  const url = `/api/merchants/${id}/keys`;
  const support = await b.signIn(await b.addPerson("support", "branch", { branchId }));
  const mine = () => b.must<MerchantKey[]>(support, "GET", url);
  expect((await mine()).find((one) => one.id === key.id)).toMatchObject({ tail: key.tail });
  const far = await b.signIn(await b.addPerson("support", "branch", { branchId: b.basra.id }));
  expect((await b.call(far, "GET", url)).statusCode).toBe(404);

  const alert = async () =>
    (
      await b.must<BranchAlert[]>(b.cookies.admin, "GET", `/api/branch-alerts?branchId=${branchId}`)
    ).find(({ kind }) => kind === "stopped_links");
  expect(await alert()).toBeUndefined();
  await b.owner.query("update merchant_keys set paused_at = now() where member_id = $1", [key.id]);
  expect(await alert()).toMatchObject({ count: 1, first: [{ id: String(id) }] });

  const stop = (cookie: string, note = "اتصل من رقمه المسجل") =>
    b.call(cookie, "POST", `${url}/${key.id}/stop`, { note });
  expect((await stop(b.cookies.najafStore)).statusCode).toBe(403);
  expect((await stop(far)).statusCode).toBe(404);
  expect((await stop(support, "")).statusCode).toBe(422);
  expect((await stop(support)).statusCode).toBe(200);
  await expect(open(secret)).rejects.toMatchObject({ code: "bad_key" });
  expect(await alert()).toBeUndefined();
  expect((await stop(support)).statusCode).toBe(404);
});

test("عشرة مفاتيح تعمل على الأكثر", async () => {
  for (let n = (await list()).length; n < 10; n++) await create({ name: `مفتاح ${n}` });
  expect((await owner.call("POST", "keys", body())).json().code).toBe("too_many_keys");
});
