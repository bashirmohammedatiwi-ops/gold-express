/** الرسائل مغلقة: تفعيل حساب التاجر بحضوره، ومن يستلم ماله، وكلمات موظفيه */
import type {
  Activation,
  ActivationPage,
  ActivationStarted,
  MemberLogin,
  MerchantApprovals,
  OwnActivationPage,
  PayoutDestination,
  Team,
  TeamAdded,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { resetMoney } from "../../../test/money.ts";
import { newPhoto } from "../../../test/photo.ts";
import { totpCode, totpStep } from "../../lib/crypto.ts";
import { AppCodes } from "../merchant-team/app-codes.ts";

let w: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let caller: string;
let shop: number;
let phone: string;
let next = 7_850_000_000;
const newNumber = () => `0${next++}`;
const NEW_PASSWORD = "his-own-pass-2026";

beforeAll(async () => {
  w = await createBranchWork({ messages: "off" });
  app = createMerchantApp(w);
  caller = await w.signIn(await w.addPerson("hq_admin", "company"));
});
afterAll(() => w.close());
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from login_throttle");
  phone = newNumber();
  shop = await openShop(phone);
});

const openShop = async (number: string, name = "أزياء البصرة") =>
  (
    await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
      ...{ name, phone: number, branchId: w.basra.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    })
  ).id;

const start = (over: { merchant?: number; phone?: string; cookie?: string } = {}) =>
  w.call(
    over.cookie ?? w.cookies.manager,
    "POST",
    `/api/merchants/${over.merchant ?? shop}/activation`,
    { phone: over.phone ?? null },
  );
const started = async (over: Parameters<typeof start>[0] = {}) => {
  const res = await start(over);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<ActivationStarted>();
};

/** يكتب كلمته المؤقتة ثم كلمته، ويربط تطبيقه. secret سره فيه */
async function setUp(number: string, temporary: string) {
  const his = app.device();
  const login = (body: object) =>
    his.must<MemberLogin>("POST", "auth/login", { phone: number, ...body });
  expect(await login({ password: temporary })).toMatchObject({
    ...{ needsPassword: true, linksApp: true, setup: null },
  });
  const { setup } = await login({ password: temporary, newPassword: NEW_PASSWORD });
  const secret = setup?.secret ?? "";
  const code = totpCode(secret, totpStep());
  await login({ password: NEW_PASSWORD, code });
  return { his, secret, usedCode: code };
}
const sendPaper = async (id: number, photo?: Buffer, cookie = w.cookies.manager) =>
  w.app.inject({
    ...{ method: "POST", url: `/api/activations/${id}/paper` },
    headers: { origin: w.config.WEB_ORIGIN, "content-type": "image/jpeg" },
    ...{ cookies: { dahab_session: cookie }, payload: photo ?? (await newPhoto()) },
  });
const decide = (id: number, approve = true, cookie = caller) =>
  w.call(cookie, "POST", `/api/activations/${id}/decision`, {
    answer: approve ? "confirmed" : "denied",
    note: "أكد أنه حضر",
  });
/** تفعيل كامل حتى موافقة الإدارة */
async function activate(over: Parameters<typeof start>[0] = {}) {
  const { activation, temporaryPassword } = await started(over);
  const owner = await setUp(activation.phone, temporaryPassword);
  expect((await sendPaper(activation.id)).statusCode).toBe(200);
  const res = await decide(activation.id);
  expect(res.statusCode, res.body).toBe(200);
  return { ...owner, id: activation.id };
}
/** الرمز مقبول مرة، فكأن نصف دقيقة مرت */
const freshCode = async (secret: string, number = phone) => {
  await w.owner.query("update merchant_people set totp_last_step = null where phone = $1", [
    number,
  ]);
  return totpCode(secret, totpStep());
};
const me = (device: Device) =>
  device.must<{ current: { isHeld: boolean } | null }>("GET", "me").then(({ current }) => current);

describe("تفعيل حساب صاحب التاجر", () => {
  test("لا يدخل قبل التفعيل، وبعده يسجل الشحنات فقط حتى توافق الإدارة", async () => {
    const page = () =>
      w.must<ActivationPage>(w.cookies.manager, "GET", `/api/merchants/${shop}/activation`);
    expect(await page()).toEqual({ isNeeded: true, linksApp: true, latest: null });
    const asked = await app.device().call("POST", "auth/code", { phone });
    expect(asked.json()).toMatchObject({ code: "in_person" });

    const { activation, temporaryPassword } = await started();
    expect(activation).toMatchObject({ state: "started", phone, contractPhone: phone });
    expect((await sendPaper(activation.id)).json()).toMatchObject({ code: "not_set_up" });
    const { his } = await setUp(phone, temporaryPassword);
    expect((await page()).latest?.state).toBe("set_up");
    expect(await me(his)).toMatchObject({ isHeld: true });
    const own = () => his.must<OwnActivationPage>("GET", "activation");
    expect((await own()).now).toMatchObject({
      ...{ signedAt: null, linkedAt: expect.any(String), callTail: phone.slice(-2) },
    });
    expect((await his.call("GET", "money")).statusCode).toBe(403);
    expect((await his.call("GET", "team")).statusCode).toBe(403);
    expect((await his.call("GET", "shipments")).statusCode).toBe(200);

    expect((await decide(activation.id)).json()).toMatchObject({ code: "no_paper" });
    const paper = (await sendPaper(activation.id)).json<Activation>();
    expect(paper).toMatchObject({ state: "sent", isMine: true });
    const { activations } = await w.must<MerchantApprovals>(
      caller,
      "GET",
      "/api/merchant-approvals",
    );
    expect(activations).toMatchObject([{ id: activation.id, isMine: false }]);
    const photo = await w.call(caller, "GET", `/api/photos/${paper.photo?.id}?size=full`);
    expect(photo.statusCode).toBe(200);

    expect((await decide(activation.id)).statusCode).toBe(200);
    expect(await me(his)).toMatchObject({ isHeld: false });
    expect(await own()).toEqual({ now: null });
    expect((await his.call("GET", "money")).statusCode).toBe(200);
  });

  test("من بدأه أو أرفق ورقته لا يوافق، ولا موظف الفرع", async () => {
    const { activation, temporaryPassword } = await started({ cookie: w.cookies.admin });
    await setUp(phone, temporaryPassword);
    await sendPaper(activation.id);
    expect((await decide(activation.id, true, w.cookies.manager)).statusCode).toBe(403);
    expect((await decide(activation.id, true, w.cookies.admin)).statusCode).toBe(403);
    expect((await decide(activation.id)).statusCode).toBe(200);
    expect((await decide(activation.id)).statusCode).toBe(404);
  });

  test("من لم يرد يبقى طلبه، ويصير بعد غيره", async () => {
    const send = async () => {
      const { activation, temporaryPassword } = await started();
      await setUp(activation.phone, temporaryPassword);
      await sendPaper(activation.id);
      return activation.id;
    };
    const first = await send();
    phone = newNumber();
    shop = await openShop(phone, "متجر ثانٍ");
    const second = await send();
    const path = `/api/activations/${first}/decision`;
    expect((await w.call(caller, "POST", path, { answer: "no_answer" })).statusCode).toBe(200);
    const { activations } = await w.must<MerchantApprovals>(
      caller,
      "GET",
      "/api/merchant-approvals",
    );
    const mine = activations.filter(({ id }) => id === first || id === second);
    expect(mine).toMatchObject([
      { id: second, tries: 0 },
      { id: first, tries: 1, state: "sent" },
    ]);
  });

  test("فرع آخر لا يبدأ تفعيل تاجر ليس له", async () => {
    expect((await start({ cookie: w.cookies.mosulManager })).statusCode).toBe(404);
    expect((await start({ cookie: w.cookies.courier })).statusCode).toBe(403);
  });

  test("الكلمة المؤقتة تنتهي بعد يوم، ومرة واحدة، ولا تُعاد كلمةً له", async () => {
    const { temporaryPassword } = await started();
    const login = (body: object) =>
      app.device().call("POST", "auth/login", { phone, password: temporaryPassword, ...body });
    expect((await login({ newPassword: temporaryPassword })).statusCode).toBe(422);
    await w.owner.query(
      "update merchant_people set temporary_until = now() - interval '1 minute' where phone = $1",
      [phone],
    );
    expect((await login({ newPassword: NEW_PASSWORD })).json()).toMatchObject({
      code: "temporary_ended",
    });
    const again = await started();
    await setUp(phone, again.temporaryPassword);
    expect((await login({ newPassword: "another-pass-2026" })).statusCode).toBe(401);
  });

  test("موظفنا لا يطلب من التاجر أن يقرأ له رمزاً", async () => {
    const codes = new AppCodes(w.db, w.config.SECRETS_KEYS);
    await expect(codes.reserve(phone, "amount_change")).rejects.toMatchObject({
      code: "in_person",
    });
  });

  test("رمز التطبيق يُقبل مرة واحدة", async () => {
    const { usedCode, secret } = await activate();
    const login = (code: string) =>
      app.device().call("POST", "auth/login", { phone, password: NEW_PASSWORD, code });
    expect((await login(usedCode)).statusCode).toBe(422);
    expect((await login(await freshCode(secret))).statusCode).toBe(200);
  });

  test("إعادة التفعيل تخرجه من أجهزته وتوقف ماله حتى موافقة جديدة", async () => {
    const { his } = await activate();
    const { payout } = await readyPayout();
    await started();
    expect((await his.call("GET", "me")).statusCode).toBe(401);
    const paid = await w.call(w.cookies.witness, "POST", `/api/payouts/${payout}/hand-over`, {
      receiverName: "علي حسن",
    });
    expect(paid.json()).toMatchObject({ code: "owner_held" });
    await activate();
    const after = await w.call(w.cookies.witness, "POST", `/api/payouts/${payout}/hand-over`, {
      receiverName: "علي حسن",
    });
    expect(after.statusCode, after.body).toBe(200);
  });

  test("الرقم الجديد لا يصير رقم العقد إلا بالموافقة، والرفض يعيد القديم", async () => {
    const contract = () =>
      w.must<{ phone: string }>(w.cookies.admin, "GET", `/api/merchants/${shop}`);
    const newPhone = newNumber();
    const { activation, temporaryPassword } = await started({ phone: newPhone });
    expect(activation).toMatchObject({ phone: newPhone, contractPhone: phone });
    const { his } = await setUp(newPhone, temporaryPassword);
    await sendPaper(activation.id);
    expect((await contract()).phone).toBe(phone);
    expect((await decide(activation.id, false)).statusCode).toBe(200);
    expect((await his.call("GET", "me")).statusCode).toBe(401);
    const login = await app.device().call("POST", "auth/login", {
      phone: newPhone,
      password: NEW_PASSWORD,
    });
    expect(login.json()).toMatchObject({ code: "not_activated" });
    const second = newNumber();
    await activate({ phone: second });
    expect((await contract()).phone).toBe(second);
  });

  test("رقم العقد لا يُغيَّر والتفعيل مفتوح، ولا بعد رفضه", async () => {
    const newPhone = newNumber();
    const { activation } = await started({ phone: newPhone });
    const patch = () =>
      w.call(w.cookies.manager, "PATCH", `/api/merchants/${shop}`, { phone: newPhone });
    expect((await patch()).json()).toMatchObject({ code: "owner_held" });
    expect((await decide(activation.id, false)).statusCode).toBe(200);
    expect((await patch()).json()).toMatchObject({ code: "owner_held" });
  });

  test("من له حساب تاجر في فرع آخر تفعّله الإدارة وحدها", async () => {
    const { rows } = await w.owner.query(
      `update merchants set branch_id = $2 where id = $1 returning id`,
      [await openShop(newNumber(), "حساب ثانٍ"), w.najaf.id],
    );
    await w.owner.query(
      "update merchant_members set phone = $2 where merchant_id = $1 and job = 'owner'",
      [rows[0].id, phone],
    );
    expect((await start()).statusCode).toBe(403);
    expect((await start({ cookie: w.cookies.admin })).statusCode).toBe(200);
  });

  test("لا يُنقل الحساب إلى رقم يعمل به شخص عند تاجر آخر", async () => {
    const other = newNumber();
    await openShop(other, "دار الأناقة");
    expect((await start({ phone: other })).statusCode).toBe(422);
  });

  test("تفعيل بدأ لتاجر برقم غيره لا يفتحه تفعيل تاجر آخر بالرقم نفسه", async () => {
    const thief = newNumber();
    await started({ phone: thief });
    const own = await openShop(newNumber(), "متجر شريك");
    await activate({ merchant: own, phone: undefined });
    const { rows } = await w.owner.query(
      `select m.owner_held_at is not null as held, t.phone from merchants m
       join merchant_members t on t.merchant_id = m.id and t.job = 'owner' where m.id = $1`,
      [shop],
    );
    expect(rows).toEqual([{ held: true, phone: thief }]);
  });

  test("صورة واحدة لا تثبت تفعيلين، ومن يتصل يعرف أن رقم العقد تبدل", async () => {
    const photo = await newPhoto();
    const first = await started();
    await setUp(phone, first.temporaryPassword);
    expect((await sendPaper(first.activation.id, photo)).statusCode).toBe(200);

    const changed = newNumber();
    shop = await openShop(newNumber(), "متجر ثانٍ");
    await w.must(w.cookies.manager, "PATCH", `/api/merchants/${shop}`, {
      ...{ name: "متجر ثانٍ", phone: changed, branchId: w.basra.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    });
    const second = await started();
    expect(second.activation.phoneChange).toMatchObject({ byName: expect.any(String) });
    await setUp(changed, second.temporaryPassword);
    expect((await sendPaper(second.activation.id, photo)).statusCode).toBe(422);
  });

  test("الورقة تُطبع", async () => {
    const { activation } = await started();
    const paper = await w.call(w.cookies.manager, "GET", `/api/activations/${activation.id}/paper`);
    expect(paper.statusCode).toBe(200);
    expect(paper.rawPayload.subarray(0, 4).toString()).toBe("%PDF");
  });
});

/** دفعة وافق عليها المدير، وبقي أن تخرج من الصندوق */
async function readyPayout(): Promise<{ payout: number }> {
  const store = await w.must<{ id: number }>(
    w.cookies.admin,
    "POST",
    `/api/merchants/${shop}/stores`,
    { name: "المتجر", branchId: w.najaf.id, address: null },
  );
  const number = await w.stored({ merchantId: shop, storeId: store.id });
  await w.goOut(w.people.courier, number);
  await w.mustAct(w.cookies.courier, number, "deliver");
  expect((await w.closeDay(w.people.courier)).statusCode).toBe(200);
  await w.must(w.cookies.witness, "POST", `/api/couriers/${w.people.courier.id}/cash-counts`, {
    notes: { "1000": 48 },
  });
  const { id } = await w.must<{ id: number }>(w.cookies.witness, "POST", "/api/payouts", {
    ...{ merchantId: shop, amount: null, method: "at_branch" },
  });
  await w.must(w.cookies.manager, "POST", `/api/payouts/${id}/approve`);
  return { payout: id };
}

describe("من يستلم مال التاجر", () => {
  const ask = async (his: Device, secret: string, receivers: string[]) =>
    his.must<PayoutDestination>("PUT", "payout-destination", {
      ...{ method: "at_branch", receivers, code: await freshCode(secret) },
    });
  const waiting = async () =>
    (await w.must<MerchantApprovals>(caller, "GET", "/api/merchant-approvals")).payees;
  const answer = (id: number, approve: boolean, cookie = caller) =>
    w.call(cookie, "POST", `/api/payee-requests/${id}/decision`, {
      answer: approve ? "confirmed" : "denied",
      note: "أكد الاسم",
    });

  test("لا يسري قبل أن تتصل به الإدارة، ولا يخرج مال وهو ينتظر", async () => {
    const { his, secret } = await activate();
    const { payout } = await readyPayout();
    const asked = await ask(his, secret, ["سعد كريم"]);
    expect(asked).toMatchObject({ receivers: [], waiting: { receivers: ["سعد كريم"] } });
    await w.owner.query("update merchants set payouts_held_until = null");
    const handOver = () =>
      w.call(w.cookies.witness, "POST", `/api/payouts/${payout}/hand-over`, {
        receiverName: "سعد كريم",
      });
    expect((await handOver()).json()).toMatchObject({ code: "payee_waiting" });
    const [request] = await waiting();
    expect(request).toMatchObject({ contractPhone: phone, wanted: { receivers: ["سعد كريم"] } });
    const id = request?.id ?? 0;
    expect((await answer(id, true, w.cookies.manager)).statusCode).toBe(403);
    expect((await answer(id, true)).statusCode).toBe(200);
    expect((await answer(id, true)).statusCode).toBe(404);
    const paid = await handOver();
    expect(paid.statusCode, paid.body).toBe(200);
  });

  test("الطلب الجديد يحل مكان الأول، والرفض يبقي المسجل", async () => {
    const { his, secret } = await activate();
    await ask(his, secret, ["سعد كريم"]);
    await ask(his, secret, ["حسن علي"]);
    const [request, ...rest] = await waiting();
    expect(rest).toEqual([]);
    expect((await answer(request?.id ?? 0, false)).statusCode).toBe(200);
    const { destination } = await his.must<{ destination: PayoutDestination }>("GET", "money");
    expect(destination).toMatchObject({ receivers: [], waiting: null });
  });
});

describe("موظفو التاجر", () => {
  const hire = (his: Device, over: object = {}) =>
    his.call("POST", "team", {
      ...{ fullName: "رنا سالم", phone: newNumber(), job: "order_entry" },
      ...{ onlyOwn: false, storeIds: [], ...over },
    });

  test("يعطيه صاحب الحساب كلمة مؤقتة، ولا يفتح له المال", async () => {
    const { his, secret } = await activate();
    const team = await his.must<Team>("GET", "team");
    expect(team.codeFrom).toBe("app");
    expect(team.jobs).not.toContain("accountant");
    const refused = await hire(his, { job: "accountant", code: await freshCode(secret) });
    expect(refused.json()).toMatchObject({ code: "needs_messages" });

    const number = newNumber();
    const { id, temporaryPassword } = (
      await hire(his, { phone: number, job: "customer_service" })
    ).json<TeamAdded>();
    const hers = app.device();
    const first = { phone: number, password: temporaryPassword };
    expect(await hers.must<MemberLogin>("POST", "auth/login", first)).toMatchObject({
      needsPassword: true,
      linksApp: false,
    });
    await hers.must("POST", "auth/login", { ...first, newPassword: NEW_PASSWORD });
    await hers.must("POST", "invites/accept", { memberId: id });
    expect(await me(hers)).toMatchObject({ job: "customer_service" });
    const asked = await hers.call("POST", `shipments/${await w.create()}/change-code`);
    expect(asked.json()).toMatchObject({ code: "owner_only" });

    const again = await his.must<{ temporaryPassword: string }>("POST", `team/${id}/password`);
    expect(again.temporaryPassword).not.toBe(temporaryPassword);
    expect((await hers.call("GET", "me")).statusCode).toBe(401);
  });

  test("خرج إلى تطبيق المصادقة ورجع: السر نفسه ربع ساعة، ثم غيره", async () => {
    const { temporaryPassword } = await started();
    const login = (password: string, newPassword?: string) =>
      app.device().must<MemberLogin>("POST", "auth/login", {
        ...{ phone, password },
        ...(newPassword && { newPassword }),
      });
    const { setup } = await login(temporaryPassword, NEW_PASSWORD);
    expect((await login(NEW_PASSWORD)).setup).toEqual(setup);
    await w.owner.query(
      "update merchant_people set totp_shown_at = now() - interval '16 minutes' where phone = $1",
      [phone],
    );
    expect((await login(NEW_PASSWORD)).setup?.secret).not.toBe(setup?.secret);
  });

  test("من يعمل عند تاجر آخر لا يعطيه هذا التاجر كلمة", async () => {
    const { his } = await activate();
    const number = newNumber();
    const { id } = (await hire(his, { phone: number })).json<TeamAdded>();
    phone = newNumber();
    shop = await openShop(phone, "متجر ثانٍ");
    const other = await activate();
    const add = () => hire(other.his, { phone: number });
    expect((await add()).json()).toMatchObject({ code: "works_elsewhere" });

    // تركه الأول، فلا يعيده وهو يعمل عند الثاني
    await his.must("POST", `team/${id}/stop`);
    expect((await add()).json<TeamAdded>().temporaryPassword).toEqual(expect.any(String));
    const back = await his.call("POST", `team/${id}/resume`);
    expect(back.json()).toMatchObject({ code: "works_elsewhere" });
  });

  test("حساب التاجر لا يُؤخذ من رقم موظف، لا بقبول دعوة ولا بتفعيل", async () => {
    const { his } = await activate();
    const number = newNumber();
    const hired = (await hire(his, { phone: number })).json<TeamAdded>();
    const hers = app.device();
    await hers.must("POST", "auth/login", {
      ...{ phone: number, password: hired.temporaryPassword, newPassword: NEW_PASSWORD },
    });
    const taken = await openShop(number, "تاجر برقم موظف");
    const { rows } = await w.owner.query(
      "select id from merchant_members where merchant_id = $1 and job = 'owner'",
      [taken],
    );
    const res = await hers.call("POST", "invites/accept", { memberId: rows[0].id });
    expect(res.statusCode).toBe(404);
    expect((await start({ merchant: taken })).statusCode).toBe(422);
  });
});

test("المفتاح الحقيقي وحساب الشريك مغلقان، والتجريبي يعمل", async () => {
  const { his, secret } = await activate();
  const key = { name: "موقعي", work: "store", powers: [], storeIds: null, addresses: [] };
  const live = await his.call("POST", "keys", {
    ...{ ...key, mode: "live", code: await freshCode(secret) },
  });
  expect(live.json()).toMatchObject({ code: "needs_messages" });
  expect((await his.call("POST", "keys", { ...key, mode: "test" })).statusCode).toBe(201);
  const partner = await w.call(w.cookies.admin, "PUT", `/api/merchants/${shop}/partner`, {
    ...{ pays: "partner", requestsPerMinute: 60, isActive: true },
  });
  expect(partner.json()).toMatchObject({ code: "needs_messages" });
});
