/** الرموز مطفأة (SIGN_IN_CODES=off): كلمة السر تؤكد، والجهاز الجديد يوافق عليه صاحبه من جهازه الأول */
import type {
  ActivationPage,
  ActivationStarted,
  MemberLogin,
  NewDevice,
  PayoutDestination,
  Team,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { newPhoto } from "../../../test/photo.ts";

const PASSWORD = "his-own-pass-2027";
let w: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let phone: string;
let shop: number;
let next = 7_860_000_000;

beforeAll(async () => {
  w = await createBranchWork({ messages: "off", signInCodes: "off" });
  app = createMerchantApp(w);
});
afterAll(() => w.close());
beforeEach(async () => {
  await w.owner.query("delete from login_throttle");
  phone = `0${next++}`;
  const created = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
    ...{ name: "أزياء البصرة", phone, branchId: w.basra.id },
    ...{ address: null, goodsType: null, allowOpen: false },
  });
  shop = created.id;
});

const login = (on: Device, body: object = {}) =>
  on.call("POST", "auth/login", { phone, password: PASSWORD, ...body });
const start = () =>
  w.must<ActivationStarted>(w.cookies.manager, "POST", `/api/merchants/${shop}/activation`, {
    phone: null,
  });
/** حضر وأخذ كلمته المؤقتة، واختار غيرها في هاتفه */
async function comesIn(temporary: string): Promise<Device> {
  const his = app.device();
  const first = await login(his, { password: temporary });
  expect(first.json()).toMatchObject({ needsPassword: true, linksApp: false });
  const second = await login(his, { password: temporary, newPassword: PASSWORD });
  expect(second.json()).toMatchObject({ needsCode: false, needsApproval: false, setup: null });
  return his;
}
async function opens(): Promise<Device> {
  const { activation, temporaryPassword } = await start();
  const his = await comesIn(temporaryPassword);
  const sent = await w.app.inject({
    ...{ method: "POST", url: `/api/activations/${activation.id}/paper` },
    payload: await newPhoto(),
    headers: { origin: w.config.WEB_ORIGIN, "content-type": "image/jpeg" },
    cookies: { dahab_session: w.cookies.manager },
  });
  expect(sent.statusCode, sent.body).toBe(200);
  const office = await w.signIn(await w.addPerson("hq_admin", "company"));
  await w.must(office, "POST", `/api/activations/${activation.id}/decision`, {
    ...{ answer: "confirmed", note: "اتصلنا به وأكد" },
  });
  return his;
}
const waiting = (on: Device) => on.must<NewDevice[]>("GET", "new-devices");
const stateOf = async (on: Device) => (await login(on)).json<MemberLogin>();
const pay = (on: Device, code: string) =>
  on.call("PUT", "payout-destination", { method: "at_branch", receivers: ["علي حسن كاظم"], code });

test("أول دخول بكلمة مؤقتة ثم كلمته، بلا رمز ولا تطبيق مصادقة، وحسابه ينتظر الإدارة", async () => {
  const page = () =>
    w.must<ActivationPage>(w.cookies.manager, "GET", `/api/merchants/${shop}/activation`);
  expect(await page()).toMatchObject({ isNeeded: true, linksApp: false });
  const { temporaryPassword } = await start();
  const his = await comesIn(temporaryPassword);
  expect(await his.must("GET", "me")).toMatchObject({ current: { isHeld: true, job: "owner" } });
  expect((await page()).latest?.state).toBe("set_up");
  expect((await pay(his, PASSWORD)).json()).toMatchObject({ code: "forbidden" });
});

test("الجهاز الثاني لا يدخل بالكلمة وحدها، ويدخل بعد «نعم، أنا» من الأول", async () => {
  const his = await opens();
  const laptop = app.device();
  expect(await stateOf(laptop)).toMatchObject({ needsApproval: true });
  expect((await laptop.call("GET", "me")).statusCode).toBe(401);
  const [asked, another] = await waiting(his);
  expect(another).toBeUndefined();
  // أعاد المحاولة، فالطلب نفسه لا طلب ثانٍ
  expect(await stateOf(laptop)).toMatchObject({ needsApproval: true });
  expect((await waiting(his)).map(({ id }) => id)).toEqual([asked?.id]);
  await his.must("POST", `new-devices/${asked?.id}/decision`, { approve: true });
  expect(await stateOf(laptop)).toMatchObject({ needsApproval: false });
  expect((await laptop.call("GET", "me")).statusCode).toBe(200);
  expect(await waiting(his)).toEqual([]);
});

test("الجهاز المرفوض لا يدخل ولو أعاد، وجهازه الأول يبقى", async () => {
  const his = await opens();
  const thief = app.device();
  await stateOf(thief);
  const [asked] = await waiting(his);
  await his.must("POST", `new-devices/${asked?.id}/decision`, { approve: false });
  expect((await login(thief)).json()).toMatchObject({ code: "device_refused" });
  expect((await login(his)).statusCode).toBe(200);
  expect(await waiting(his)).toEqual([]);
});

test("لا يقرر أحد في جهاز ليس لحسابه، وثلاثة طلبات أكثر ما ينتظر", async () => {
  const his = await opens();
  for (let i = 0; i < 5; i += 1) await stateOf(app.device());
  const asked = await waiting(his);
  expect(asked).toHaveLength(3);
  phone = `0${next++}`;
  shop = (
    await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
      ...{ name: "دار الأناقة", phone, branchId: w.basra.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    })
  ).id;
  const other = await opens();
  const stolen = await other.call("POST", `new-devices/${asked[0]?.id}/decision`, {
    approve: true,
  });
  expect(stolen.statusCode).toBe(404);
});

test("من يستلم ماله يُغيَّر بكلمة السر، وينتظر مكالمة الإدارة كما كان", async () => {
  const his = await opens();
  expect((await pay(his, "123456")).statusCode).toBe(422);
  const changed = await pay(his, PASSWORD);
  expect(changed.statusCode, changed.body).toBe(200);
  expect(changed.json<PayoutDestination>().waiting).not.toBeNull();
  expect(await his.must<Team>("GET", "team")).toMatchObject({ codeFrom: "password" });
});

test("كلمة تُخمَّن للتأكيد تقف بعد 15 خطأ في اليوم", async () => {
  const his = await opens();
  for (let i = 0; i < 15; i += 1) expect((await pay(his, `wrong-${i}`)).statusCode).toBe(422);
  expect((await pay(his, PASSWORD)).statusCode).toBe(429);
});

test("ضاع جهازه: تفعيل جديد في الفرع يخرج الأول ويفتح الجديد", async () => {
  const his = await opens();
  const { temporaryPassword } = await start();
  expect((await his.call("GET", "me")).statusCode).toBe(401);
  const fresh = await comesIn(temporaryPassword);
  expect((await fresh.call("GET", "me")).statusCode).toBe(200);
});

test("يبدّل كلمته وهو داخل: تخرج أجهزته الأخرى، ويبقى هو", async () => {
  const his = await opens();
  const change = (currentPassword: string, newPassword: string) =>
    his.call("POST", "own-password", { currentPassword, newPassword });
  expect((await change("not-his-word", "another-word-2027")).json()).toMatchObject({
    fields: { currentPassword: expect.any(String) },
  });
  expect((await change(PASSWORD, PASSWORD)).statusCode).toBe(422);
  const laptop = app.device();
  await stateOf(laptop);
  const [asked] = await waiting(his);
  await his.must("POST", `new-devices/${asked?.id}/decision`, { approve: true });
  await stateOf(laptop);
  expect((await laptop.call("GET", "me")).statusCode).toBe(200);

  expect((await change(PASSWORD, "another-word-2027")).statusCode).toBe(200);
  expect((await his.call("GET", "me")).statusCode).toBe(200);
  expect((await laptop.call("GET", "me")).statusCode).toBe(401);
  expect((await login(app.device())).statusCode).toBe(401);
  const { rows } = await w.owner.query<{ action: string }>(
    "select action from audit_log where action like 'team.%' order by id desc limit 2",
  );
  expect(rows.map(({ action }) => action)).toEqual(["team.password_set", "team.device_approved"]);
});

test("هاتف واحد يدخل منه ستة تجار بالدور: يرجع كل منهم بكلمته وحدها", async () => {
  const shared = await opens();
  const owners = [phone];
  for (let at = 2; at <= 6; at += 1) {
    phone = `0${next++}`;
    const other = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
      ...{ name: `متجر البصرة ${at}`, phone, branchId: w.basra.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    });
    shop = other.id;
    const { temporaryPassword } = await start();
    await shared.must("POST", "auth/logout");
    const first = { password: temporaryPassword, newPassword: PASSWORD };
    expect((await login(shared, first)).json()).toMatchObject({ needsApproval: false });
    owners.push(phone);
  }
  for (const back of [...owners, ...owners]) {
    await shared.must("POST", "auth/logout");
    const again = await shared.call("POST", "auth/login", { phone: back, password: PASSWORD });
    expect(again.json(), back).toMatchObject({ needsApproval: false });
  }
  // وجهاز لم يدخل منه أحد يبقى ينتظر
  expect(await stateOf(app.device())).toMatchObject({ needsApproval: true });
});
