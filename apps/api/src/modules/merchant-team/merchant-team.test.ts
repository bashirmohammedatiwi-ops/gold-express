import type { MemberMe, MerchantFile, MerchantMember, PhoneClash, Team } from "@dahab/shared";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { createWorld, type World } from "../../../test/world.ts";
import type { Member } from "../../lib/member.ts";
import { createMessages } from "../../lib/messages.ts";
import { Signs } from "../../lib/signs.ts";
import { MemberLogin } from "./member-login.ts";
import { MessageCodes } from "./phone-codes.ts";

let w: World;
let app: ReturnType<typeof createMerchantApp>;
let admin: string;
let support: string;
let shop: number;
let karrada: number;
let mansour: number;
let owner: Device;
let manager: Device;
const OWNER = "07811110000";
const LIMITS = { onlyOwn: false };
let next = 0;
const phone = () => `0782${String(2_000_000 + next++)}`;

const merchant = async (name: string, number: string) =>
  (
    await w.must<{ id: number }>(admin, "POST", "/api/merchants", {
      ...{ name, phone: number, branchId: w.najaf.id },
      ...{ address: null, goodsType: null, allowOpen: false },
    })
  ).id;
const store = async (merchantId: number, name: string) =>
  (
    await w.must<{ id: number }>(admin, "POST", `/api/merchants/${merchantId}/stores`, {
      ...{ name, branchId: w.najaf.id, address: null },
    })
  ).id;

/** يطلب رمزاً جديداً على هاتف صاحب الحساب */
const freshCode = async () => {
  await owner.must("POST", "owner-code");
  await w.owner.query("delete from login_throttle where key like 'code:%'");
  return app.codeOf(OWNER);
};
const hire = async (by: Device, over: object = {}) => {
  const number = phone();
  const body = { fullName: "زيد حسن", phone: number, job: "packing", storeIds: [karrada] };
  const { id } = await by.must<{ id: number }>("POST", "team", { ...body, ...LIMITS, ...over });
  return { id, phone: number };
};
const inTeam = async (id: number) =>
  (await owner.must<Team>("GET", "team")).members.find((one) => one.id === id);

beforeAll(async () => {
  w = await createWorld();
  app = createMerchantApp(w);
  admin = await w.signIn(await w.addPerson("hq_admin", "company"));
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.najaf.id }));
  shop = await merchant("متجر ليان", OWNER);
  karrada = await store(shop, "الكرادة");
  mansour = await store(shop, "المنصور");
  owner = await app.join(OWNER);
  const hired = await hire(owner, { job: "store_manager", code: await freshCode() });
  manager = await app.join(hired.phone);
});
afterAll(async () => {
  vi.restoreAllMocks();
  await w.close();
});

describe("الدخول", () => {
  test("صاحب الحساب يفعّل حسابه برمز على رقمه، ويدخل إلى تاجره مباشرة", async () => {
    const me = await owner.must<MemberMe>("GET", "me");
    expect(me.current).toMatchObject({ merchantId: shop, job: "owner", allStores: true });
  });

  test("رقم لا نعرفه يأخذ الجواب نفسه ولا تصله رسالة", async () => {
    const res = await app.device().call("POST", "auth/code", { phone: "07899999999" });
    expect(res.statusCode).toBe(200);
    expect(app.received.has("07899999999")).toBe(false);
  });

  test("الجهاز الجديد يحتاج رمزاً، والمعروف تكفيه الكلمة", async () => {
    const tablet = app.device();
    const login = { phone: OWNER, password: app.PASSWORD };
    expect(await tablet.must("POST", "auth/login", login)).toMatchObject({ needsCode: true });
    expect((await tablet.call("GET", "me")).statusCode).toBe(401);
    const code = app.codeOf(OWNER);
    const wrong = code === "000000" ? "000001" : "000000";
    expect((await tablet.call("POST", "auth/login", { ...login, code: wrong })).statusCode).toBe(
      422,
    );
    expect(await tablet.must("POST", "auth/login", { ...login, code })).toMatchObject({
      needsCode: false,
    });
    await tablet.must("POST", "auth/logout");
    expect(await tablet.must("POST", "auth/login", login)).toMatchObject({ needsCode: false });
  });

  test("الرمز يُستعمل مرة، ولا يصلح لغير غرضه، ويموت بعد خمس محاولات", async () => {
    const { phone: his } = await hire(owner);
    const phone1 = app.device();
    const set = (code: string) =>
      phone1.call("POST", "auth/password", { phone: his, code, password: app.PASSWORD });
    await phone1.must("POST", "auth/code", { phone: his });
    const code = app.codeOf(his);
    expect((await set(await freshCode())).statusCode).toBe(422);
    expect((await set(code)).statusCode).toBe(200);
    expect((await set(code)).statusCode).toBe(422);

    await phone1.must("POST", "auth/code", { phone: his });
    const second = app.codeOf(his);
    const wrong = second === "123456" ? "654321" : "123456";
    for (let i = 0; i < 5; i++) expect((await set(wrong)).statusCode).toBe(422);
    expect((await set(second)).statusCode).toBe(422);
  });

  test("صاحب الحساب ينقله إلى رقم جديد برمزين، ويتوقف خروج ماله يوماً", async () => {
    const old = phone();
    const id = await merchant("متجر ينتقل", old);
    const his = await app.join(old);
    const fresh = phone();
    const move = (over: object = {}, by = his) =>
      by.call("PUT", "owner-phone", { phone: fresh, newCode: "000000", code: "000000", ...over });
    await his.must("POST", "owner-phone/code", { phone: fresh });
    expect(app.received.get(fresh)).toContain("متجر ينتقل");
    const newCode = app.codeOf(fresh);
    await his.must("POST", "owner-code");
    const code = app.codeOf(old);
    const other = (right: string) => (right === "111111" ? "222222" : "111111");
    expect((await move({ newCode: other(newCode), code })).json().fields).toHaveProperty("newCode");
    expect((await move({ newCode, code: other(code) })).json().fields).toHaveProperty("code");
    // رمز طلبه غيره للرقم نفسه لا ينقل هذا الحساب، ورقم آخر لا يُثبته هذا الرمز
    expect((await move({ phone: phone(), newCode, code })).statusCode).toBe(422);

    expect((await move({ newCode, code })).statusCode).toBe(200);
    expect((await his.call("GET", "me")).statusCode).toBe(401);
    const file = await w.must<MerchantFile>(admin, "GET", `/api/merchants/${id}`);
    expect(file.phone).toBe(fresh);
    const held = await w.owner.query(
      "select payouts_held_until > now() + interval '23 hours' as held from merchants where id = $1",
      [id],
    );
    expect(held.rows).toEqual([{ held: true }]);

    // بكلمته نفسها ورمز للجهاز، والرقم القديم لم يعد يفتحه
    const login = { phone: fresh, password: app.PASSWORD };
    const next = app.device();
    expect(await next.must("POST", "auth/login", login)).toMatchObject({ needsCode: true });
    await next.must("POST", "auth/login", { ...login, code: app.codeOf(fresh) });
    expect((await next.must<MemberMe>("GET", "me")).current).toMatchObject({
      ...{ merchantId: id, job: "owner" },
    });
    const before = app.device();
    await before.must("POST", "auth/login", { phone: old, password: app.PASSWORD });
    await before.must("POST", "auth/login", {
      ...{ phone: old, password: app.PASSWORD, code: app.codeOf(old) },
    });
    expect((await before.must<MemberMe>("GET", "me")).places).toEqual([]);
    await w.owner.query("delete from login_throttle where key like 'code:%'");
  });

  test("لا ينتقل الحساب إلى رقم تاجر آخر أو موظف عندنا، ولا ينقله موظفه", async () => {
    const staff = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
    const [old, taken] = [phone(), phone()];
    await merchant("متجر ثابت", old);
    await merchant("متجر جاره", taken);
    const his = await app.join(old);
    for (const [to, status] of [
      [taken, 409],
      [staff.phone, 409],
      [old, 422],
    ] as const) {
      await his.call("POST", "owner-phone/code", { phone: to });
      const newCode = to === old ? "111111" : app.codeOf(to);
      await his.must("POST", "owner-code");
      const res = await his.call("PUT", "owner-phone", {
        ...{ phone: to, newCode, code: app.codeOf(old) },
      });
      expect(res.statusCode).toBe(status);
    }
    expect((await his.must<MemberMe>("GET", "me")).phone).toBe(old);
    expect((await manager.call("POST", "owner-phone/code", { phone: phone() })).statusCode).toBe(
      403,
    );
    await w.owner.query("delete from login_throttle where key like 'code:%'");
  });

  test("كلمة جديدة تُخرجه من كل أجهزته", async () => {
    const { phone: his } = await hire(owner);
    const old = await app.join(his);
    await app.join(his);
    expect((await old.call("GET", "me")).statusCode).toBe(401);
  });

  test("رقم وصل حد اليوم: يراه الدعم ويفتحه بسبب، ثلاث مرات في اليوم لا أكثر", async () => {
    const url = `/api/merchants/${shop}/team`;
    const find = async () =>
      (await w.must<MerchantMember[]>(support, "GET", url)).find((one) => one.phone === OWNER);
    const isBlocked = async () => (await find())?.codesBlocked;
    const id = (await find())?.id;
    const ask = async () =>
      (await app.device().call("POST", "auth/code", { phone: OWNER })).statusCode;
    const open = (cookie: string) =>
      w.call(cookie, "POST", `${url}/${id}/codes`, { note: "اتصل من رقمه المسجل" });
    const reachLimit = () =>
      w.owner.query(
        `insert into login_throttle (key, failures) values ('code:day:password:${OWNER}', 10)
         on conflict (key) do update set failures = 10`,
      );
    await reachLimit();
    expect(await isBlocked()).toBe(true);
    expect(await ask()).toBe(429);
    for (let i = 0; i < 3; i++) {
      await reachLimit();
      expect((await open(support)).statusCode).toBe(200);
    }
    expect(await isBlocked()).toBe(false);
    expect(await ask()).toBe(200);
    expect((await open(support)).json().code).toBe("opened_often");
    const courier = await w.signIn(
      await w.addPerson("courier", "branch", { branchId: w.najaf.id }),
    );
    expect((await open(courier)).statusCode).toBe(403);
    const far = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
    expect((await open(far)).statusCode).toBe(404);
  });

  test("من لم يثبت رقمه برمز لا يقبل دعوة، ولو كان يدخل بكلمته", async () => {
    const { id, phone: number } = await hire(owner);
    const hers = app.device();
    await hers.must("POST", "auth/code", { phone: number });
    const answer = { phone: number, code: app.codeOf(number), password: app.PASSWORD };
    await hers.must("POST", "auth/password", answer);
    await w.owner.query("update merchant_people set phone_proven_at = null where phone = $1", [
      number,
    ]);
    const accept = () => hers.call("POST", "invites/accept", { memberId: id });
    expect((await accept()).json()).toMatchObject({ code: "prove_phone" });
    await hers.must("POST", "auth/code", { phone: number });
    await hers.must("POST", "auth/password", { ...answer, code: app.codeOf(number) });
    expect((await accept()).statusCode).toBe(200);
    await owner.must("POST", `team/${id}/stop`);
    await w.owner.query("delete from login_throttle where key like 'code:%'");
  });

  test("بدأ تفعيله والرسائل مغلقة ثم عملت: يفتحه رمز يصل رقم عقده وحده", async () => {
    const [contract, typed] = [phone(), phone()];
    const held = await merchant("تاجر موقوف", contract);
    await w.owner.query("update merchants set owner_held_at = now() where id = $1", [held]);
    await w.owner.query(
      "update merchant_members set phone = $2 where merchant_id = $1 and job = 'owner'",
      [held, typed],
    );
    await w.owner.query(
      `insert into merchant_activations (merchant_id, phone, contract_phone, started_by, started_by_name)
       select $1, $2, $3, id, full_name from users limit 1`,
      [held, typed, contract],
    );
    const his = await app.join(contract);
    const { current } = await his.must<MemberMe>("GET", "me");
    expect(current).toMatchObject({ merchantId: held, isHeld: false });
  });

  test("كثرة طلب الرموز لرقم واحد تتوقف", async () => {
    const { phone: his } = await hire(owner);
    const asked = [];
    for (let i = 0; i < 6; i++) {
      asked.push((await app.device().call("POST", "auth/code", { phone: his })).statusCode);
    }
    expect(asked).toEqual([200, 200, 200, 200, 200, 429]);
    await w.owner.query("delete from login_throttle where key like 'code:%'");
  });

  test("عشرة رموز لرقم في اليوم، ولا يقفل طالبها الدخول على صاحبه", async () => {
    const { phone: his } = await hire(owner);
    await app.join(his);
    const anyone = app.device();
    const quarterLater = () =>
      w.owner.query("update login_throttle set since = since - interval '16 minutes'");
    let sent = 0;
    for (let i = 0; i < 15; i++) {
      if (i % 5 === 0) await quarterLater();
      const res = await anyone.call("POST", "auth/code", { phone: his });
      if (res.statusCode === 200) sent++;
      else expect(res.json()).toMatchObject({ code: "day_limit" });
    }
    expect(sent).toBe(10);
    const login = { phone: his, password: app.PASSWORD };
    expect(await app.device().must("POST", "auth/login", login)).toMatchObject({ needsCode: true });
    await w.owner.query("delete from login_throttle where key like 'code:%'");
  });

  test("المحاولات الخاطئة تُعد على الرقم، فلا يفيد رمز جديد من يخمّن", async () => {
    const { phone: his } = await hire(owner);
    const guesser = app.device();
    const guess = async (code: string) =>
      (
        await guesser.call("POST", "auth/password", { phone: his, code, password: app.PASSWORD })
      ).json().code;
    let real = "";
    for (let i = 0; i < 15; i++) {
      if (i % 5 === 0) {
        await guesser.must("POST", "auth/code", { phone: his });
        real = app.codeOf(his);
      }
      expect(await guess(real === "111111" ? "222222" : "111111")).toBe("invalid");
    }
    await guesser.must("POST", "auth/code", { phone: his });
    expect(await guess(app.codeOf(his))).toBe("day_limit");
    await w.owner.query("delete from login_throttle where key like 'code:%'");
  });

  test("تعطل الإرسال لا يكشف من له حساب", async () => {
    const { phone: his } = await hire(owner);
    const meta = { ip: "10.0.0.9", userAgent: null };
    const key = Buffer.alloc(32, 1);
    const failed = vi.fn();
    const send = vi.fn().mockRejectedValue(new Error("provider is down"));
    const down = new MemberLogin(
      w.db,
      new MessageCodes(w.db, { assertOn: () => undefined, send }, key, failed),
    );
    await down.askForPassword(his, meta);
    await down.askForPassword("07899999998", meta);
    expect(send).toHaveBeenCalledOnce();
    expect(failed).toHaveBeenCalledOnce();

    const off = new MemberLogin(
      w.db,
      new MessageCodes(
        w.db,
        createMessages({ MESSAGES: "off", TRAINING: false }, new Signs(w.db)),
        key,
        failed,
      ),
    );
    for (const phone of [his, "07899999998"]) {
      await expect(off.askForPassword(phone, meta)).rejects.toMatchObject({ code: "messages_off" });
    }
  });

  test("جهازان لكل موظف: الثالث ينهي أقدمها", async () => {
    const { phone: his } = await hire(owner);
    const first = await app.join(his);
    const more = [];
    for (let i = 0; i < 2; i++) {
      const one = app.device();
      const login = { phone: his, password: app.PASSWORD };
      await one.must("POST", "auth/login", login);
      await one.must("POST", "auth/login", { ...login, code: app.codeOf(his) });
      more.push(one);
    }
    expect((await first.call("GET", "me")).statusCode).toBe(401);
    for (const one of more) expect((await one.call("GET", "me")).statusCode).toBe(200);
    await w.owner.query("delete from login_throttle where key like 'code:%'");
  });

  test("جلسة التاجر لا تفتح شيئاً عندنا، وجلستنا لا تفتح تطبيقه", async () => {
    const { dahab_merchant: token = "" } = owner.cookies;
    expect((await w.call(token, "GET", "/api/merchants")).statusCode).toBe(401);
    const ours = await w.app.inject({
      url: "/api/merchant-app/team",
      cookies: { dahab_merchant: admin, dahab_session: admin },
    });
    expect(ours.statusCode).toBe(401);
  });
});

describe("من يضيف من", () => {
  test("مدير المتجر يضيف لمتجره أربعة أعمال، ولا يظهر له المحاسب ويرفضه السيرفر", async () => {
    const team = await manager.must<Team>("GET", "team");
    expect(team.jobs).toEqual(["order_entry", "packing", "customer_service", "viewer"]);
    expect(team.stores).toEqual([{ id: karrada, name: "الكرادة" }]);
    await hire(manager);
    const body = { fullName: "محاسب", phone: phone(), storeIds: [], ...LIMITS };
    for (const job of ["accountant", "store_manager"]) {
      const res = await manager.call("POST", "team", { ...body, job });
      expect(res.statusCode).toBe(403);
    }
  });

  test("ولا يعطي متجراً ليس له، ولا صلاحية، ولا حداً أعلى", async () => {
    const body = { fullName: "سجاد", job: "packing", storeIds: [karrada], ...LIMITS };
    for (const over of [
      { storeIds: [mansour] },
      { powers: ["fee.read"] },
      { discountPerShipment: 20_000 },
    ]) {
      const res = await manager.call("POST", "team", { ...body, phone: phone(), ...over });
      expect(res.statusCode).toBeGreaterThanOrEqual(400);
      expect(res.statusCode).toBeLessThan(500);
    }
  });

  test("لا يوقف من يعمل في الكرادة والمنصور، ولا من فُتحت له صلاحية. صاحب الحساب يوقفهما", async () => {
    const both = await hire(owner, { storeIds: [karrada, mansour] });
    const trusted = await hire(owner, { powers: ["fee.read"] });
    for (const { id } of [both, trusted]) {
      expect((await manager.call("POST", `team/${id}/stop`)).statusCode).toBe(403);
      await owner.must("POST", `team/${id}/stop`);
    }
  });

  test("ولا يفك قيداً وضعه صاحب الحساب، ولا يعيد من أوقفه", async () => {
    const { id } = await hire(owner, { job: "order_entry", onlyOwn: true });
    const work = { fullName: "زيد حسن", job: "order_entry", storeIds: [karrada], onlyOwn: false };
    expect((await manager.call("PUT", `team/${id}`, work)).statusCode).toBe(403);
    expect(await inTeam(id)).toMatchObject({ onlyOwn: true });

    const { id: stopped } = await hire(owner);
    await owner.must("POST", `team/${stopped}/stop`);
    expect((await manager.call("POST", `team/${stopped}/resume`)).statusCode).toBe(403);
    await owner.must("POST", `team/${stopped}/resume`);
    await manager.must("POST", `team/${stopped}/stop`);
    await manager.must("POST", `team/${stopped}/resume`);
  });

  test("تاجر بلا متاجر: مديره يرى فريقه ويضيف ويوقف، ولا يرى المحاسب", async () => {
    const number = phone();
    await merchant("بلا متاجر", number);
    const boss = await app.join(number);
    const code = async () => {
      await boss.must("POST", "owner-code");
      return app.codeOf(number);
    };
    const alone = { storeIds: [] };
    const hired = await hire(boss, { ...alone, job: "store_manager", code: await code() });
    await hire(boss, { ...alone, job: "accountant", code: await code() });
    const his = await app.join(hired.phone);
    const { id } = await hire(his, alone);
    const { members } = await his.must<Team>("GET", "team");
    expect(members.map(({ job }) => job)).toEqual(["store_manager", "packing"]);
    await his.must("POST", `team/${id}/stop`);
  });

  test("لا يغيّر أحد عمل نفسه، ولا صاحب الحساب", async () => {
    const { members } = await manager.must<Team>("GET", "team");
    const self = members.find(({ job }) => job === "store_manager");
    const body = { fullName: "أنا", job: "viewer", storeIds: [karrada], ...LIMITS };
    expect((await manager.call("PUT", `team/${self?.id}`, body)).statusCode).toBe(403);
    const ownerId = (await owner.must<MemberMe>("GET", "me")).current?.memberId;
    expect((await owner.call("PUT", `team/${ownerId}`, body)).statusCode).toBe(403);
  });

  test("من لا يدير الفريق لا يراه", async () => {
    const packer = await app.join((await hire(owner)).phone);
    expect((await packer.call("GET", "team")).statusCode).toBe(403);
    expect((await packer.call("GET", "team-log")).statusCode).toBe(403);
  });

  test("المال وإدارة الفريق ورفع الحد لا تمر بلا رمز، والرمز لمرة واحدة", async () => {
    const { id } = await hire(owner);
    const body = { fullName: "زيد حسن", job: "packing", storeIds: [karrada], ...LIMITS };
    for (const over of [
      { powers: ["money.use"] },
      { powers: ["team.manage"] },
      { discountPerShipment: 15_000 },
    ]) {
      const res = await owner.call("PUT", `team/${id}`, { ...body, ...over });
      expect(res.json()).toMatchObject({ code: "code_needed" });
    }
    const code = await freshCode();
    await owner.must("PUT", `team/${id}`, { ...body, discountPerShipment: 15_000, code });
    expect(await inTeam(id)).toMatchObject({ discountPerShipment: 15_000 });
    const again = await owner.call("PUT", `team/${id}`, { ...body, powers: ["money.use"], code });
    expect(again.statusCode).toBe(422);
  });

  test("من له المال يرى الحساب كله. وتبديل عمله يعيد الصلاحيات والحدين إلى الأصل", async () => {
    const { id } = await hire(owner, {
      ...{ powers: ["money.use"], discountPerDay: 300_000, code: await freshCode() },
    });
    expect(await inTeam(id)).toMatchObject({ allStores: true, stores: [] });
    await owner.must("PUT", `team/${id}`, {
      ...{ fullName: "زيد حسن", job: "viewer", storeIds: [mansour], ...LIMITS },
    });
    expect(await inTeam(id)).toMatchObject({
      ...{ powers: [], allStores: false, stores: [{ id: mansour }], discountPerDay: 100_000 },
    });
  });

  test("موظف تاجر لا يرى فريق تاجر آخر ولا يمسه", async () => {
    const other = "07833330000";
    await merchant("دار الأناقة", other);
    const stranger = await app.join(other);
    const { id } = await hire(owner);
    expect((await stranger.must<Team>("GET", "team")).members).toHaveLength(1);
    expect((await stranger.call("POST", `team/${id}/stop`)).statusCode).toBe(404);
  });

  test("عشرون موظفاً، ثم يتوقف العدد", async () => {
    const number = "07844440000";
    const id = await merchant("متجر كبير", number);
    await w.owner.query(
      `insert into merchant_members (merchant_id, full_name, phone, job, powers, all_stores,
         discount_per_shipment, discount_per_day)
       select $1, 'موظف', '0785000' || lpad(i::text, 4, '0'), 'viewer', '{}', false, 0, 0
       from generate_series(1, 20) i`,
      [id],
    );
    const his = await app.join(number);
    const res = await his.call("POST", "team", {
      ...{ fullName: "الحادي والعشرون", phone: phone(), job: "viewer", storeIds: [], ...LIMITS },
    });
    expect(res.json()).toMatchObject({ code: "team_full" });
  });
});

describe("الإيقاف والعودة", () => {
  test("أُوقف وتطبيقه مفتوح: يُرفض أول طلب يرسله", async () => {
    const { id, phone: his } = await hire(owner);
    const open = await app.join(his);
    expect((await open.call("GET", "me")).statusCode).toBe(200);
    await owner.must("POST", `team/${id}/stop`);
    expect((await open.call("GET", "me")).statusCode).toBe(401);
    await owner.must("POST", `team/${id}/resume`);
    expect(await inTeam(id)).toMatchObject({ state: "active" });
  });

  test("يعمل عند تاجرين وأوقفه أحدهما: يبقى عمله عند الثاني", async () => {
    const other = "07866660000";
    await merchant("عطور دجلة", other);
    const second = await app.join(other);
    const { id, phone: his } = await hire(owner);
    const body = { fullName: "زيد", phone: his, job: "viewer", storeIds: [], ...LIMITS };
    await second.must("POST", "team", body);
    const person = await app.join(his);
    const { invites } = await person.must<MemberMe>("GET", "me");
    await person.must("POST", "invites/accept", { memberId: invites[0]?.memberId ?? 0 });
    const { places } = await person.must<MemberMe>("GET", "me");
    expect(places.map((place) => place.merchantName)).toEqual(["عطور دجلة", "متجر ليان"]);
    const stays = places.find((place) => place.memberId !== id);
    await person.must("POST", "place", { memberId: stays?.memberId ?? 0 });

    await owner.must("POST", `team/${id}/stop`);
    const me = await person.must<MemberMe>("GET", "me");
    expect(me.places.map((place) => place.merchantName)).toEqual(["عطور دجلة"]);
    expect(me.current?.merchantName).toBe("عطور دجلة");
    expect((await person.call("POST", "place", { memberId: id })).statusCode).toBe(404);
  });

  test("الدعوة 48 ساعة، وتُعاد بضغطة", async () => {
    const { id, phone: his } = await hire(owner);
    await w.owner.query("update merchant_members set invite_ends_at = now() where id = $1", [id]);
    expect(await inTeam(id)).toMatchObject({ state: "invite_ended" });
    await app.device().must("POST", "auth/code", { phone: his });
    expect(app.received.has(his)).toBe(false);
    await owner.must("POST", `team/${id}/invite`);
    await app.join(his);
    expect(await inTeam(id)).toMatchObject({ state: "active" });
  });

  test("من لم يدخل 60 يوماً يتوقف، ويعيده صاحب الحساب لا مدير المتجر", async () => {
    const { id, phone: his } = await hire(owner);
    const open = await app.join(his);
    await w.owner.query(
      "update merchant_members set last_seen_at = now() - interval '61 days' where id = $1",
      [id],
    );
    await w.app.background.runNow("idle_members");
    expect(await inTeam(id)).toMatchObject({ state: "stopped", stopReason: "idle" });
    expect((await open.call("GET", "me")).statusCode).toBe(401);
    expect((await manager.call("POST", `team/${id}/resume`)).statusCode).toBe(403);
    await owner.must("POST", `team/${id}/resume`);
    await w.app.background.runNow("idle_members");
    expect(await inTeam(id)).toMatchObject({ state: "active" });
  });

  test("الدعم يوقف بطلب صاحب الحساب، ولا يوقف صاحب الحساب ولا يعيد أحداً", async () => {
    const { id } = await hire(owner);
    const url = `/api/merchants/${shop}/team`;
    const note = "اتصل من رقمه المثبت وأكد اسمه";
    const branch = await w.signIn(
      await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
    );
    await w.must(branch, "GET", url);
    expect((await w.call(branch, "POST", `${url}/${id}/stop`, { note })).statusCode).toBe(403);
    await w.must(support, "POST", `${url}/${id}/stop`, { note });
    expect(await inTeam(id)).toMatchObject({ state: "stopped", stopReason: "support" });
    const team = await w.must<Team["members"]>(support, "GET", url);
    const boss = team.find(({ job }) => job === "owner");
    expect((await w.call(support, "POST", `${url}/${boss?.id}/stop`, { note })).statusCode).toBe(
      403,
    );
    expect((await manager.call("POST", `team/${id}/resume`)).statusCode).toBe(403);
    await owner.must("POST", `team/${id}/resume`);
  });

  test("كل فعل باسم صاحبه في سجل الفريق", async () => {
    const { id } = await hire(manager);
    await owner.must("POST", `team/${id}/stop`);
    const { items } = await owner.must<{ items: { action: string; actorName: string }[] }>(
      "GET",
      "team-log",
    );
    expect(items.slice(0, 2)).toMatchObject([
      { action: "team.stopped", actorName: "متجر ليان" },
      { action: "team.added", actorName: "زيد حسن" },
    ]);
  });

  test("ما فعله موظف واحد وحده، من سجل الفريق", async () => {
    await hire(owner);
    const { id: managerId } = (await owner.must<Team>("GET", "team")).members.find(
      ({ job }) => job === "store_manager",
    ) as { id: number };
    const { items } = await owner.must<{ items: { actorName: string }[] }>(
      "GET",
      `team-log?memberId=${managerId}`,
    );
    expect(new Set(items.map(({ actorName }) => actorName))).toEqual(new Set(["زيد حسن"]));
  });
});

describe("القاعدة نفسها", () => {
  /** كأن خطأ في الكود نسي شرط التاجر */
  const asManager = async <T extends object>(query: string): Promise<T[]> => {
    const { id } = (await owner.must<Team>("GET", "team")).members.find(
      ({ job }) => job === "store_manager",
    ) as { id: number };
    const member = { id, merchantId: shop } as Member;
    return w.db.asMember(member, async (tx) => (await tx.execute(sql.raw(query))).rows as T[]);
  };

  test("موظف التاجر لا يقرأ إلا تاجره وفريقه وسجله", async () => {
    await merchant("تاجر آخر", phone());
    expect(await asManager("select id from merchants")).toEqual([{ id: shop }]);
    expect(await asManager("select distinct merchant_id from merchant_members")).toEqual([
      { merchant_id: shop },
    ]);
    expect(await asManager("select distinct merchant_id from audit_log")).toEqual([
      { merchant_id: shop },
    ]);
  });

  test("ولا يقرأ شيئاً من بيانات الشركة", async () => {
    const { rows } = await w.owner.query<{ name: string }>(
      `select c.relname as name from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p')
         and has_table_privilege('dahab_app', c.oid, 'select')`,
    );
    /** تاجره وفريقه. وما بعدها اسم الشركة وأسماء الأدوار، ولا سر فيها */
    const open = ["merchants", "stores", "merchant_members", "merchant_member_stores", "audit_log"];
    const readable = [];
    for (const { name } of rows) {
      const [first] = await asManager(`select 1 from ${name} limit 1`);
      if (first && !open.includes(name)) readable.push(name);
    }
    expect(readable.sort()).toEqual(["parties", "role_scopes", "roles"]);
  });

  test("ولا يرفع نفسه ولا يكتب باسم غيره", async () => {
    const own = "id = nullif(current_setting('app.member_id'), '')::int";
    const raise = `update merchant_members set discount_per_day = 9 where ${own} returning id`;
    expect(await asManager(raise)).toEqual([]);
    const forge = `insert into audit_log (action, merchant_id) values ('team.stopped', ${shop})`;
    await expect(asManager(forge)).rejects.toThrow();
  });
});

describe("تنزيل الفريق", () => {
  const download = (by: Device, name: string, format: string) =>
    w.app.inject({ url: `/api/exports/${name}?format=${format}`, cookies: by.cookies });

  test("لصاحب الحساب، ويُكتب في سجله. ومغلق لمدير المتجر حتى يُفتح له", async () => {
    for (const name of ["my-team", "my-team-log"]) {
      for (const format of ["xlsx", "pdf"]) {
        expect((await download(owner, name, format)).statusCode).toBe(200);
      }
      expect((await download(manager, name, "xlsx")).statusCode).toBe(403);
    }
    const { items } = await owner.must<{ items: object[] }>("GET", "team-log");
    expect(items[0]).toMatchObject({ action: "export.downloaded", entityLabel: "سجل الفريق" });
  });
});

describe("رقم عندنا وعند تاجر", () => {
  // الفريق امتلأ من الاختبارات قبله
  beforeAll(() =>
    w.owner.query(
      "update merchant_members set stopped_at = now(), stop_reason = 'team' where stopped_at is null and merchant_id = $1 and job in ('packing', 'viewer', 'order_entry')",
      [shop],
    ),
  );
  const clashes = () => w.must<PhoneClash[]>(admin, "GET", "/api/phone-clashes");

  test("رقم مندوبنا لا يدخل فريق تاجر حتى تسمح الإدارة، ولا نخبر التاجر بالسبب", async () => {
    const courier = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
    const body = { fullName: "حيدر", phone: courier.phone, job: "viewer", storeIds: [karrada] };
    const res = await owner.call("POST", "team", { ...body, ...LIMITS });
    expect(res.json()).toMatchObject({ message: "لا يمكن إضافة هذا الرقم، تواصل معنا" });
    await owner.call("POST", "team", { ...body, ...LIMITS });
    const mine = (await clashes()).filter((one) => one.phone === courier.phone);
    expect(mine).toMatchObject([{ side: "merchant", merchantName: "متجر ليان", isAllowed: null }]);
    const url = `/api/phone-clashes/${mine[0]?.id}/decision`;
    expect((await w.call(support, "POST", url, { approve: true, note: null })).statusCode).toBe(
      403,
    );
    await w.must(admin, "POST", url, { approve: true, note: null });
    await owner.must("POST", "team", { ...body, ...LIMITS });

    const number = phone();
    await merchant("تاجر آخر", number);
    const other = await app.join(number);
    const same = { ...body, storeIds: [], ...LIMITS };
    expect((await other.call("POST", "team", same)).statusCode).toBe(409);
    const his = (await clashes()).find((one) => one.merchantName === "تاجر آخر");
    const decide = (approve: boolean) =>
      w.must(admin, "POST", `/api/phone-clashes/${his?.id}/decision`, {
        ...{ approve, note: approve ? null : "مندوب عندنا" },
      });
    await decide(false);
    expect((await other.call("POST", "team", same)).statusCode).toBe(409);
    await decide(true);
    await other.must("POST", "team", same);
  });

  test("أُضيف عندنا وعند تاجر في اللحظة نفسها: يمر واحد", async () => {
    for (let i = 0; i < 4; i++) {
      const number = phone();
      const sides = await Promise.all([
        owner.call("POST", "team", {
          ...{ fullName: "كرار", phone: number, job: "viewer", storeIds: [karrada], ...LIMITS },
        }),
        w.call(admin, "POST", "/api/users", {
          ...{ fullName: "كرار", phone: number, role: "courier", scope: "branch" },
          ...{ regionId: null, branchId: w.najaf.id, stationId: null },
        }),
      ]);
      expect(sides.filter((res) => res.statusCode === 409)).toHaveLength(1);
      expect(sides.filter((res) => res.statusCode < 300)).toHaveLength(1);
    }
  });

  test("تاجر جديد رقمه لموظف عندنا: يُفتح بعد السماح، ولا يفتح السماح نفسه تاجراً ثانياً", async () => {
    const { phone: his } = await w.addPerson("courier", "branch", { branchId: w.najaf.id });
    const open = (name: string) =>
      w.call(admin, "POST", "/api/merchants", {
        ...{ name, phone: his, branchId: w.najaf.id },
        ...{ address: null, goodsType: null, allowOpen: false },
      });
    const waiting = async () =>
      (await clashes()).filter((one) => one.phone === his && one.isAllowed === null);
    expect((await open("متجر أول")).statusCode).toBe(409);
    const [asked] = await waiting();
    await w.must(admin, "POST", `/api/phone-clashes/${asked?.id}/decision`, {
      ...{ approve: true, note: null },
    });
    expect((await open("متجر أول")).statusCode).toBe(201);
    expect((await open("متجر ثانٍ")).statusCode).toBe(409);
    const [again] = await waiting();
    expect(again).toMatchObject({ merchantName: null });
    expect((await clashes()).find(({ id }) => id === asked?.id)?.merchantName).toBe("متجر أول");
  });

  test("ومن الجهة الثانية: مندوب جديد رقمه في فريق تاجر", async () => {
    const { phone: his } = await hire(owner);
    const body = {
      ...{ fullName: "كرار", phone: his, role: "courier", scope: "branch" },
      ...{ regionId: null, branchId: w.najaf.id, stationId: null },
    };
    const res = await w.call(admin, "POST", "/api/users", body);
    expect(res.json()).toMatchObject({ code: "phone_clash" });
    const [asked] = await clashes();
    expect(asked).toMatchObject({ phone: his, side: "staff", branchName: "النجف" });
    await w.must(admin, "POST", `/api/phone-clashes/${asked?.id}/decision`, {
      ...{ approve: false, note: "يعمل عند تاجر" },
    });
    expect((await w.call(admin, "POST", "/api/users", body)).statusCode).toBe(409);
  });

  test("رقم صاحب حساب مفعّل لا يغيّره موظف عندنا", async () => {
    const url = `/api/merchants/${shop}`;
    const res = await w.call(admin, "PATCH", url, { phone: phone() });
    expect(res.json()).toMatchObject({ code: "owner_phone" });
    const fresh = phone();
    const quiet = await merchant("متجر لم يفعّل", phone());
    await w.must(admin, "PATCH", `/api/merchants/${quiet}`, { phone: fresh });
    const his = await app.join(fresh);
    expect((await his.must<MemberMe>("GET", "me")).current?.merchantId).toBe(quiet);
  });
});
