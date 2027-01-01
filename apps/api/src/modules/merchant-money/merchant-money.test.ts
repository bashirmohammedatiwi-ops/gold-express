/** مال التاجر من تطبيقه. الحالات المرقمة من الحالات الخمس عشرة المتفق عليها لموظفي التاجر */
import { randomUUID } from "node:crypto";
import type {
  OwnDueList,
  OwnMoney,
  OwnPayout,
  OwnPayoutList,
  OwnShipment,
  PayoutDestination,
  PayoutDetail,
  PayoutOffer,
} from "@dahab/shared";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { OWNER_URL } from "../../../test/env.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let courier: Person;
let shop: number;
let storeId: number;
let owner: Device;
let ownerPhone: string;
let next = 7_840_000_000;
const phone = () => `0${next++}`;

beforeAll(async () => {
  w = await createBranchWork();
  app = createMerchantApp(w);
  courier = w.people.courier;
});
afterAll(() => w.close());
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from login_throttle");
  ownerPhone = phone();
  ({ shop, storeId } = await openShop(ownerPhone));
  owner = await app.join(ownerPhone);
});

async function openShop(number: string) {
  const merchant = await w.must<{ id: number }>(w.cookies.admin, "POST", "/api/merchants", {
    ...{ name: "أزياء البصرة", phone: number, branchId: w.basra.id },
    ...{ address: null, goodsType: null, allowOpen: false },
  });
  const store = await w.must<{ id: number }>(
    w.cookies.admin,
    "POST",
    `/api/merchants/${merchant.id}/stores`,
    { name: "المتجر", branchId: w.najaf.id, address: null },
  );
  return { shop: merchant.id, storeId: store.id };
}
const freshCode = async () => {
  await owner.must("POST", "owner-code");
  await w.owner.query("delete from login_throttle where key like 'code:%'");
  return app.codeOf(ownerPhone);
};
const hire = async (job: string) => {
  const number = phone();
  const { id } = await owner.must<{ id: number }>("POST", "team", {
    ...{ fullName: "رنا سالم", phone: number, job, onlyOwn: false },
    ...{ storeIds: job === "accountant" ? [] : [storeId], code: await freshCode() },
  });
  return { id, device: await app.join(number) };
};
/** كم طلباً ينتظر قفلاً عند غيره الآن */
const waitingForLock = async () => {
  const { rows } = await w.owner.query<{ count: number }>(
    `select count(*)::int as count from pg_stat_activity
     where datname = current_database() and wait_event_type = 'Lock'`,
  );
  return rows[0]?.count;
};
/** شحنات صافي كل منها 48,000 أو أقل بأجرتها، ونقدها في الصندوق */
const ready = async (count: number) => {
  const numbers: string[] = [];
  for (let i = 0; i < count; i++) numbers.push(await w.stored({ merchantId: shop, storeId }));
  await w.owner.query("delete from courier_days");
  await w.goOut(courier, ...numbers);
  for (const number of numbers) await w.mustAct(w.cookies.courier, number, "deliver");
  expect((await w.closeDay(courier)).statusCode).toBe(200);
  await w.must(w.cookies.witness, "POST", `/api/couriers/${courier.id}/cash-counts`, {
    notes: { "1000": (count * 48_000) / 1000 },
  });
  return numbers;
};
const money = (by = owner) => by.must<OwnMoney>("GET", "money");
const request = (over: object = {}) => ({
  ...{ requestId: randomUUID(), amount: null, method: "at_branch" },
  ...over,
});
const ask = (by: Device, over: object = {}) => by.must<OwnPayout>("POST", "payouts", request(over));
const step = (cookie: string, id: number, action: string, body?: object) =>
  w.call(cookie, "POST", `/api/payouts/${id}/${action}`, body);
const stepped = async (cookie: string, id: number, action: string, body?: object) => {
  const res = await step(cookie, id, action, body);
  expect(res.statusCode, res.body).toBe(200);
  return res.json<PayoutDetail>();
};
const staff = (id: number) => w.must<PayoutDetail>(w.cookies.manager, "GET", `/api/payouts/${id}`);
const setDestination = async (receivers: string[]) =>
  owner.must<PayoutDestination>("PUT", "payout-destination", {
    ...{ method: "at_branch", receivers },
    code: await freshCode(),
  });
/** سجل من يستلم، ومرّ يوم الانتظار */
const register = async (...receivers: string[]) => {
  await setDestination(receivers);
  await w.owner.query("update merchants set payouts_held_until = now() where id = $1", [shop]);
};
const approved = async (id: number) => {
  await stepped(w.cookies.witness, id, "review");
  await stepped(w.cookies.manager, id, "approve");
};

describe("الرصيد والكشوف", () => {
  test("كل دينار في خانته، والمجموع هو كل المستحق", async () => {
    await ready(2);
    const before = await money();
    expect(before.available).toBeGreaterThan(0);
    expect(before).toMatchObject({ waiting: 0, reserved: 0, owes: 0, open: null });
    const payout = await ask(owner);
    expect(payout).toMatchObject({ amount: before.available, lineCount: 2, mayCancel: true });
    expect(payout.cash - payout.fee).toBe(payout.amount);
    expect(await money()).toMatchObject({
      ...{ available: 0, reserved: before.available, due: before.due },
      open: { id: payout.id },
    });
    const lines = await owner.must<OwnDueList>("GET", `dues?payoutId=${payout.id}`);
    expect(lines.items).toHaveLength(2);
    expect(lines.items[0]).toMatchObject({ recipientName: expect.any(String), place: "reserved" });
  });

  test("من يُدفع له عند التسليم يرى سقفه وما استعمل منه", async () => {
    expect((await money()).early).toBeNull();
    await w.owner.query(
      `insert into early_pays (merchant_id, status, ceiling, requested_by, requested_by_name, starts_at)
       select $1, 'active', 500000, id, full_name, now() from users limit 1`,
      [shop],
    );
    expect((await money()).early).toEqual({ ceiling: 500_000, used: 0, isPaused: false });
    await w.owner.query(
      "update early_pays set paused_at = now(), pause_reason = 'debt' where merchant_id = $1",
      [shop],
    );
    expect((await money()).early).toMatchObject({ isPaused: true });
  });

  test("الحالة 1: موظف الإدخال يفتح رابط كشف فلا يرى رقماً", async () => {
    await ready(1);
    const payout = await ask(owner);
    const { device: clerk } = await hire("order_entry");
    const paths = [
      ...["money", "dues", "payouts", `payouts/${payout.id}`, "payout-offer?amount=1000"],
      ...[
        "my-money?format=xlsx",
        "my-payouts?format=xlsx",
        `my-payout?format=xlsx&id=${payout.id}`,
      ],
    ];
    for (const path of paths) {
      const res = await clerk.call("GET", path.startsWith("my-") ? `../exports/${path}` : path);
      expect(res.statusCode, path).toBe(403);
      expect(res.json().message).toBe("ليست لديك صلاحية");
      expect(res.body).not.toMatch(/\d{4}/);
    }
    expect((await clerk.call("POST", "payouts", request())).statusCode).toBe(403);
  });

  test("تاجر آخر لا يفتح الكشف ولا أسطره ولا يلغيه", async () => {
    await ready(1);
    const payout = await ask(owner);
    const otherPhone = phone();
    await openShop(otherPhone);
    const other = await app.join(otherPhone);
    expect((await other.call("GET", `payouts/${payout.id}`)).statusCode).toBe(404);
    expect((await other.call("POST", `payouts/${payout.id}/cancel`)).statusCode).toBe(404);
    const lines = await other.must<OwnDueList>("GET", `dues?payoutId=${payout.id}`);
    expect(lines.items).toEqual([]);
    expect((await other.must<OwnPayoutList>("GET", "payouts")).items).toEqual([]);
  });

  test("ملفاته الثلاثة تنزل Excel وPDF", async () => {
    await ready(1);
    const { id } = await ask(owner);
    for (const name of ["my-money?", "my-payouts?", `my-payout?id=${id}&`]) {
      for (const format of ["xlsx", "pdf"]) {
        const res = await owner.call("GET", `../exports/${name}format=${format}`);
        expect(res.statusCode, name + res.body.slice(0, 200)).toBe(200);
      }
    }
  });

  test("ملاحظة موظفينا على دفعة جارية لا تصل التاجر، وسبب الرفض يصله", async () => {
    await ready(1);
    const { id } = await ask(owner);
    await w.owner.query("update payouts set note = 'كلام بيننا' where id = $1", [id]);
    expect((await owner.must<OwnPayout>("GET", `payouts/${id}`)).reason).toBeNull();
    await w.owner.query("update payouts set status = 'cancelled', ended_at = now() where id = $1", [
      id,
    ]);
    expect((await owner.must<OwnPayout>("GET", `payouts/${id}`)).reason).toBe("كلام بيننا");
  });
});

describe("طلب المال", () => {
  test("الشك فيه لا يصله من سبب الرفض", async () => {
    await ready(1);
    const { id } = await ask(owner);
    await stepped(w.cookies.witness, id, "reject", { refusal: "fraud_case", note: "قضية 1038" });
    expect((await owner.must<OwnPayout>("GET", `payouts/${id}`)).reason).toBe(
      "يحتاج مراجعة، اتصل بفرعك",
    );
  });

  test("الضغط مرتين طلب واحد", async () => {
    await ready(1);
    const body = request();
    const twice = await Promise.all([
      owner.must<OwnPayout>("POST", "payouts", body),
      owner.must<OwnPayout>("POST", "payouts", body),
    ]);
    expect(twice[0]?.id).toBe(twice[1]?.id);
    expect((await owner.call("POST", "payouts", request())).json().code).toBe("payout_open");
  });

  test("جزء من المبلغ: يصله ما عُرض عليه قبل أن يطلب", async () => {
    await ready(3);
    const { available } = await money();
    const wanted = available - 1000;
    const offer = await owner.must<PayoutOffer>("GET", `payout-offer?amount=${wanted}`);
    expect(offer).toMatchObject({ lineCount: 2, amount: (available / 3) * 2 });
    expect((await ask(owner, { amount: wanted })).amount).toBe(offer.amount);
  });

  test("الفرع يعرف أنه من التطبيق ومن طلبه، ثم يوافق ويدفع", async () => {
    await ready(1);
    const { id } = await ask(owner);
    expect(await staff(id)).toMatchObject({ isFromApp: true, status: "requested", ownerBy: null });
    await stepped(w.cookies.witness, id, "review");
    await stepped(w.cookies.manager, id, "approve");
    expect((await owner.call("POST", `payouts/${id}/cancel`)).statusCode).toBe(403);
    await stepped(w.cookies.witness, id, "hand-over", { receiverName: "علي حسن" });
    expect(await owner.must("GET", `payouts/${id}`)).toMatchObject({
      status: "paid",
      receiverName: "علي حسن",
    });
  });

  test("صفحة الطلب تقول أين ماله: عند المندوب، ثم جاهز، ثم في كشف، ثم استلمه. لمن يرى المال وحده", async () => {
    const number = await w.stored({ merchantId: shop, storeId });
    const dueOf = async (by = owner) =>
      (await by.must<OwnShipment>("GET", `shipments/${number}`)).due;
    expect(await dueOf()).toBeNull();
    await w.owner.query("delete from courier_days");
    await w.goOut(courier, number);
    await w.mustAct(w.cookies.courier, number, "deliver");
    expect(await dueOf()).toEqual({ place: "waiting", payoutId: null });
    const { device: service } = await hire("customer_service");
    expect(await dueOf(service)).toBeNull();
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    await w.must(w.cookies.witness, "POST", `/api/couriers/${courier.id}/cash-counts`, {
      notes: { "1000": 48 },
    });
    expect(await dueOf()).toEqual({ place: "available", payoutId: null });
    const { id } = await ask(owner);
    expect(await dueOf()).toEqual({ place: "reserved", payoutId: id });
    await approved(id);
    await stepped(w.cookies.witness, id, "hand-over", { receiverName: "علي حسن" });
    expect(await dueOf()).toEqual({ place: "paid", payoutId: id });
  });

  test("يلغيه من طلبه أو صاحب الحساب، ولا يلغي المحاسب طلب غيره", async () => {
    await ready(1);
    await register("علي حسن");
    const { device: accountant } = await hire("accountant");
    const his = await ask(accountant);
    await accountant.must("POST", `payouts/${his.id}/cancel`);
    expect((await money()).available).toBe(his.amount);
    const owners = await ask(owner);
    expect((await accountant.call("POST", `payouts/${owners.id}/cancel`)).statusCode).toBe(403);
    const again = await owner.must<OwnPayout>("POST", `payouts/${owners.id}/cancel`);
    expect(again).toMatchObject({ status: "cancelled", mayCancel: false });
  });
});

describe("لمن يخرج المال", () => {
  test("الموظف لا يطلبه قبل أن يسجل صاحب الحساب من يستلم، ولا بطريقة غير المسجلة", async () => {
    await ready(1);
    const { device: accountant } = await hire("accountant");
    const early = await accountant.call("POST", "payouts", request());
    expect([early.statusCode, early.json().code]).toEqual([409, "destination_missing"]);
    await register("علي حسن");
    expect((await accountant.call("POST", "payouts", request({ method: "sent" }))).statusCode).toBe(
      422,
    );
    const { id } = await ask(accountant);
    await approved(id);
    const toHimself = await step(w.cookies.witness, id, "hand-over", { receiverName: "رنا سالم" });
    expect(toHimself.statusCode).toBe(422);
    await stepped(w.cookies.witness, id, "hand-over", { receiverName: "علي حسن" });
  });

  test("خرج المال ثم تغيّرت الجهة: يُؤكد لمن كان مسجلاً عند خروجه فقط", async () => {
    await ready(1);
    await register("علي حسن");
    const { id } = await ask(owner, { method: "sent" });
    await approved(id);
    const carrier = { carrierId: courier.id };
    await stepped(w.cookies.witness, id, "send", carrier);
    await setDestination(["زينب فاضل"]);
    expect(await staff(id)).toMatchObject({ receivers: ["علي حسن"], heldUntil: null });
    const confirm = (receiverName: string) =>
      step(w.cookies.manager, id, "confirm", { receiverName });
    expect((await confirm("زينب فاضل")).statusCode).toBe(422);
    expect((await confirm("علي حسن")).statusCode).toBe(200);
  });

  test("خرج المال وعاد إلى الصندوق: يُقاس على الجهة المسجلة الآن", async () => {
    await ready(1);
    await register("علي حسن");
    const { id } = await ask(owner, { method: "sent" });
    await approved(id);
    await stepped(w.cookies.witness, id, "send", { carrierId: courier.id });
    await setDestination(["زينب فاضل"]);
    await stepped(w.cookies.witness, id, "bring-back", { note: "لم يجد أحداً" });
    expect(await staff(id)).toMatchObject({ receivers: ["زينب فاضل"] });
  });
});

describe("موظف طلب ثم خرج من عمله", () => {
  const askedThenStopped = async () => {
    await ready(1);
    await register("علي حسن");
    const { id: memberId, device } = await hire("accountant");
    const payout = await ask(device);
    await owner.must("POST", `team/${memberId}/stop`);
    return payout;
  };

  test("الحالة 7: يتوقف الطلب حتى يؤكده صاحب الحساب، ثم يكمل", async () => {
    const { id } = await askedThenStopped();
    const paused = await owner.must<OwnPayout>("GET", `payouts/${id}`);
    expect(paused).toMatchObject({ mayConfirm: true, mayCancel: true });
    expect(new Date(paused.ownerBy ?? 0).getTime()).toBeGreaterThan(Date.now());
    const seen = await staff(id);
    expect(seen.ownerBy).toBe(paused.ownerBy);
    expect(seen.actions).not.toContain("approve");
    expect((await step(w.cookies.witness, id, "review")).statusCode).toBe(403);

    await owner.must("POST", `payouts/${id}/confirm`);
    await stepped(w.cookies.witness, id, "review");
    await stepped(w.cookies.manager, id, "approve");
    await stepped(w.cookies.witness, id, "hand-over", { receiverName: "علي حسن" });
  });

  test("الحالة 7: يتوقف أيضاً بعد الموافقة ما دام المال في الصندوق", async () => {
    await ready(1);
    await register("علي حسن");
    const { id: memberId, device } = await hire("accountant");
    const { id } = await ask(device);
    await stepped(w.cookies.witness, id, "review");
    await stepped(w.cookies.manager, id, "approve");
    await owner.must("POST", `team/${memberId}/stop`);
    const res = await step(w.cookies.witness, id, "hand-over", { receiverName: "علي حسن" });
    expect(res.statusCode).toBe(403);
    expect(res.json().message).toContain("تأكيد صاحب الحساب");
  });

  test("الحالة 14: مرّ يوم العمل بلا رد، فيُلغى ويعود المبلغ متاحاً", async () => {
    const { id, amount } = await askedThenStopped();
    await w.app.background.runNow("payout_confirmations");
    expect((await money()).open?.id).toBe(id);
    await w.owner.query("update payouts set owner_by = now() - interval '1 minute' where id = $1", [
      id,
    ]);
    await w.app.background.runNow("payout_confirmations");
    expect(await money()).toMatchObject({ available: amount, reserved: 0, open: null });
    const ended = await owner.must<OwnPayout>("GET", `payouts/${id}`);
    expect(ended).toMatchObject({ status: "cancelled", ownerBy: null, mayConfirm: false });
    expect(ended.reason).toContain("صاحب الحساب");
  });

  test("رُفض وهو متوقف: يبقى مرفوضاً بسببه، ولا ينتظر أحداً", async () => {
    const { id } = await askedThenStopped();
    const refusal = { refusal: "wrong_lines", note: "شحنة ليست له" };
    await stepped(w.cookies.witness, id, "reject", refusal);
    await w.app.background.runNow("payout_confirmations");
    expect(await owner.must<OwnPayout>("GET", `payouts/${id}`)).toMatchObject({
      ...{ status: "rejected", ownerBy: null, mayConfirm: false, mayCancel: false },
      reason: "خطأ في الشحنات: شحنة ليست له",
    });
    await expect(
      w.owner.query("update payouts set owner_by = now() where id = $1", [id]),
    ).rejects.toThrow("payouts_owner_while_open");
  });

  test("تغيير عمله إلى عمل بلا مال مثل إيقافه، وتغيير اسمه لا يوقف شيئاً", async () => {
    await ready(1);
    await register("علي حسن");
    const { id: memberId, device } = await hire("accountant");
    const { id } = await ask(device);
    const as = async (over: object) =>
      owner.must("PUT", `team/${memberId}`, {
        ...{ fullName: "رنا", job: "accountant", storeIds: [], onlyOwn: false },
        ...{ code: await freshCode(), ...over },
      });
    await as({ fullName: "رنا سالم حسن" });
    expect((await owner.must<OwnPayout>("GET", `payouts/${id}`)).ownerBy).toBeNull();
    await as({ job: "order_entry", storeIds: [storeId] });
    expect((await owner.must<OwnPayout>("GET", `payouts/${id}`)).ownerBy).not.toBeNull();
  });

  test("الإيقاف والطلب في اللحظة نفسها: لا يبقى طلب يمضي بلا صاحبه", async () => {
    await ready(1);
    await register("علي حسن");
    const { id: memberId, device } = await hire("accountant");
    const holder = new Client({ connectionString: OWNER_URL });
    await holder.connect();
    try {
      // يوقف الطلب بعد أن فُحصت صلاحيته وقبل أن يُحفظ، وهي أضيق لحظة بينهما
      await holder.query("begin");
      await holder.query("select 1 from merchants where id = $1 for update", [shop]);
      const asking = device.call("POST", "payouts", request());
      await expect.poll(waitingForLock).toBe(1);
      const stopping = owner.must("POST", `team/${memberId}/stop`);
      // إما أن ينتظر الإيقاف الطلب، أو ينتهي قبله كما كان الخطأ
      await Promise.race([stopping, expect.poll(waitingForLock).toBe(2)]);
      await holder.query("commit");
      expect((await asking).statusCode).toBe(200);
      await stopping;
    } finally {
      await holder.end();
    }
    expect((await money()).open?.ownerBy).toEqual(expect.any(String));
  });
});

describe("جهة الاستلام", () => {
  test("لا يغيرها إلا صاحب الحساب وبرمز صحيح", async () => {
    const { device: accountant } = await hire("accountant");
    const body = { method: "at_branch", receivers: ["علي حسن"], code: "123456" };
    expect((await accountant.call("PUT", "payout-destination", body)).statusCode).toBe(403);
    const code = await freshCode();
    const wrong = code === "000000" ? "000001" : "000000";
    expect(
      (await owner.call("PUT", "payout-destination", { ...body, code: wrong })).statusCode,
    ).toBe(422);
    expect((await money()).destination.receivers).toEqual([]);
  });

  test("بعد تغييرها لا يخرج مال يوماً كاملاً، ثم لا يستلم غير المسجلين", async () => {
    await ready(1);
    const set = await setDestination(["علي حسن", "علي حسن", "زينب فاضل"]);
    expect(set.receivers).toEqual(["علي حسن", "زينب فاضل"]);
    const { id } = await ask(owner);
    await stepped(w.cookies.witness, id, "review");
    await stepped(w.cookies.manager, id, "approve");
    expect(await staff(id)).toMatchObject({ receivers: set.receivers, heldUntil: set.heldUntil });
    const handOver = (receiverName: string) =>
      step(w.cookies.witness, id, "hand-over", { receiverName });
    expect((await handOver("علي حسن")).json().code).toBe("destination_new");

    await w.owner.query("update merchants set payouts_held_until = now() where id = $1", [shop]);
    expect((await handOver("شخص آخر")).statusCode).toBe(422);
    expect((await handOver("زينب فاضل")).statusCode).toBe(200);
  });

  test("حفظها كما هي لا يوقف المال من جديد", async () => {
    await setDestination(["علي حسن"]);
    await w.owner.query("update merchants set payouts_held_until = now() where id = $1", [shop]);
    expect((await setDestination(["علي حسن"])).heldUntil).toBeNull();
  });
});
