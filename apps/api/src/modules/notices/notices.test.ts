/** صندوق التنبيهات: من يصله كل خبر ومتى، وما يفتحه، وما يخرج إلى الهاتف */
import { randomUUID } from "node:crypto";
import {
  isoDayOf,
  MEMBER_JOBS,
  type MemberPower,
  memberCan,
  type NoticeList,
  OPTIONAL_POWERS,
  type OwnHandoverWork,
  type OwnProblemSent,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import type { Device } from "../../../test/merchant-app.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";
import { cleanUp } from "../../cleanup.ts";
import type { PushMessage } from "../../lib/push.ts";
import { tellTheDay } from "./day-notice.ts";
import { sendNotices } from "./push.ts";

let b: BranchWork;
let m: MerchantWork;
let manager: Device;
let service: Device;
let packing: Device;
let inBasra: Device;
let accountant: Device;
/** مندوب البصرة، ومندوب النجف الذي يستلم من التاجر */
let courier: string;
let najafDriver: string;

const inbox = (by: Device) => by.must<NoticeList>("GET", "notices");
const brief = ({ items }: NoticeList) => items.map(({ title, opens }) => ({ title, ...opens }));
const seenBy = async (by: Device) => brief(await inbox(by));
const courierInbox = (cookie: string) =>
  b.must<NoticeList>(cookie, "GET", "/api/courier-app/notices");
const failed = (number: string, reason: string) =>
  m.put(
    number,
    `status = 'out_for_delivery', failure_reason = '${reason}', attempt_failed_at = clock_timestamp(),
      address_failed_at = case when '${reason}' = 'address_problem' then now() end`,
  );
/** عند باب الزبون */
const atDoor = async (): Promise<string> => {
  const number = await b.stored();
  await b.goOut(b.people.courier, number);
  await b.accept(b.people.courier);
  return number;
};

beforeAll(async () => {
  b = await createBranchWork();
  await b.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  m = await createMerchantWork(b);
  manager = (await m.hire("store_manager")).device;
  service = (await m.hire("customer_service")).device;
  packing = (await m.hire("packing")).device;
  inBasra = (await m.hire("customer_service", [], { governorates: ["basra"] })).device;
  accountant = (await m.hire("accountant")).device;
  courier = await b.signIn(b.people.courier);
  najafDriver = await b.signIn(b.people.najafDriver);
});
beforeEach(async () => {
  await b.owner.query("delete from notices");
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

describe("ما يصل التاجر وموظفيه", () => {
  test("الزبون لا يدفع المبلغ: مدير المتجر الآن، وصاحب الحساب بعده، ويُطفأ بالجواب", async () => {
    const number = await atDoor();
    await b.must(courier, "POST", `/api/shipments/${number}/amounts`, {
      ...{ requestId: randomUUID(), amount: 40_000, reason: "agreed_less", note: null },
    });
    const told = { title: "الزبون يريد أن يدفع مبلغاً آخر", what: "shipment", id: number };
    expect(await seenBy(manager)).toEqual([told]);
    expect((await inbox(m.owner)).unread).toBe(0);
    for (const other of [service, packing, accountant, m.stranger]) {
      expect(await seenBy(other)).toEqual([]);
    }
    const { amount } = await m.open(number, manager);
    const answer = (value: string, by: Device) =>
      by.must("POST", `amounts/${amount?.ask?.id}/answer`, { answer: value });
    await answer("to_owner", manager);
    expect((await inbox(manager)).unread).toBe(0);
    expect(await seenBy(m.owner)).toEqual([told]);

    await answer("refuse", m.owner);
    expect(await inbox(m.owner)).toMatchObject({ unread: 0, items: [{ isRead: true }] });
    const { items } = await courierInbox(courier);
    expect(items).toMatchObject([
      { title: "رفض التاجر", opens: { what: "shipment", id: number }, isRead: false },
    ]);
  });

  test("هاتف خطأ وعنوان ناقص: من يطلب التغيير وحده، وما تراكم يُجمع ولا يرن مرتين", async () => {
    const first = await m.create();
    const mosul = await m.create({ governorate: "nineveh", areaId: b.areas.mosul });
    await failed(first, "wrong_number");
    expect(await seenBy(service)).toEqual([
      { title: "هاتف الزبون خطأ", what: "shipment", id: first },
    ]);
    expect(await seenBy(packing)).toEqual([]);
    await b.owner.query("update notices set pushed_at = now()");
    await failed(mosul, "address_problem");
    const { items, unread } = await inbox(service);
    expect(unread).toBe(1);
    expect(items[0]).toMatchObject({
      ...{ title: "طلبات تنتظر تصحيحك", text: "2 طلبات بهاتف خطأ أو عنوان ناقص" },
      opens: { what: "needs" },
    });
    const { rows } = await b.owner.query("select count(pushed_at)::int as n from notices");
    expect(rows[0].n).toBeGreaterThan(0);
    // من يعمل في البصرة لا يعرف شيئاً عن الموصل
    expect(await seenBy(inBasra)).toEqual([
      { title: "هاتف الزبون خطأ", what: "shipment", id: first },
    ]);
    await failed(await m.create(), "no_answer");
    expect((await inbox(service)).unread).toBe(1);
  });

  test("المندوب في الطريق، ثم العدد أمامه، ثم يُطفأ حين يؤكده أحدهم", async () => {
    await m.create();
    const { places } = await m.owner.must<OwnHandoverWork>("GET", "handover-work");
    const time = places[0]?.times[0];
    const { id } = await m.owner.must<{ id: number }>("POST", "pickups", {
      ...{ requestId: randomUUID(), storeId: null, note: null, day: time?.day, part: time?.part },
    });
    await b.must(b.cookies.najafStore, "PUT", `/api/pickups/${id}/courier`, {
      courierId: b.people.najafDriver.id,
    });
    const [given] = (await courierInbox(najafDriver)).items;
    expect(given).toMatchObject({ title: "استلام جديد عليك", opens: { what: "pickups" } });
    expect(given?.text).toContain("متجر ليان");
    await b.must(najafDriver, "POST", `/api/pickups/${id}/set-out`);
    expect(await seenBy(packing)).toEqual([
      { title: "المندوب في الطريق إليك", what: "pickups", id: String(id) },
    ]);

    const [ready] = await m.numbers("place=yours");
    const count = await b.must<{ id: number }>(najafDriver, "POST", "/api/handovers", {
      ...{ merchantId: b.shop, storeId: null },
    });
    await b.must(najafDriver, "POST", `/api/handovers/${count.id}/items`, { code: ready });
    await b.must(najafDriver, "POST", `/api/handovers/${count.id}/send`);
    const [newest] = await seenBy(packing);
    expect(newest).toEqual({
      ...{ title: "أكّد العدد مع المندوب", what: "handover", id: String(count.id) },
    });
    // في العدد ما لا يراه من يعمل في محافظة واحدة
    expect(await seenBy(inBasra)).toEqual([]);
    await packing.must("POST", `handovers/${count.id}/answer`, {
      ...{ agrees: true, count: 1, flaws: [] },
    });
    const { items } = await inbox(m.owner);
    expect(items.find(({ opens }) => opens.what === "handover")?.isRead).toBe(true);
  });

  test("ردنا على طلبه لمن كتبه، وإذا خرج من عمله فلصاحب الحساب", async () => {
    const asker = await m.hire("customer_service");
    const { ticket } = await asker.device.must<OwnProblemSent>("POST", "tickets", {
      ...{ requestId: randomUUID(), number: await b.stored(), payoutId: null, isCourier: false },
      ...{ text: null, photoIds: [], problem: "late" },
    });
    const reply = () =>
      b.must(b.cookies.admin, "POST", `/api/tickets/${ticket.id}/steps`, {
        ...{ step: "reply", note: "خرجت اليوم مع المندوب" },
      });
    await reply();
    const told = { title: "وصل رد على رسالتك", what: "ticket", id: String(ticket.id) };
    expect(await seenBy(asker.device)).toEqual([told]);
    expect(await seenBy(m.owner)).toEqual([]);
    await m.owner.must("POST", `team/${asker.id}/stop`);
    await reply();
    expect(await seenBy(m.owner)).toEqual([told]);
  });

  test("المال لمن له المال، والتعويض لمن يتابع المطالبات أيضاً", async () => {
    const { rows } = await b.owner.query(
      `insert into payouts (merchant_id, merchant_name, branch_id, status, method, amount, line_count,
         due_at, prepared_by, prepared_by_name)
       values ($1, 'متجر ليان', $2, 'reviewed', 'cash', 40000, 1, now(), $3, 'x') returning id`,
      [b.shop, b.najaf.id, b.people.courier.id],
    );
    const payout = (status: string) =>
      b.owner.query(
        `update payouts set status = $2, ended_at = case when $2 = 'cancelled' then now() end
         where id = $1`,
        [rows[0].id, status],
      );
    await payout("approved");
    const ready = { title: "كشفك جاهز للدفع", what: "payout", id: String(rows[0].id) };
    expect(await seenBy(accountant)).toEqual([ready]);
    expect(await seenBy(m.owner)).toEqual([ready]);
    expect(await seenBy(manager)).toEqual([]);
    await payout("cancelled");
    expect((await seenBy(accountant))[0]?.title).toBe("توقف كشف كان جاهزاً");

    const number = await b.stored();
    await b.owner.query(
      `with file as (insert into cases (kind, value, note, shipment_id, branch_id)
         select 'lost', 0, 'x', id, $2 from shipments where number = $1 returning id, shipment_id)
       insert into compensations (case_id, shipment_id, merchant_id, merchant_name, branch_id, amount,
         reason, basis, note, needed_scope, needed_people)
       select id, shipment_id, $3, 'x', $2, 45000, 'lost', 'declared', 'x', 'branch', 1 from file`,
      [number, b.najaf.id, b.shop],
    );
    await b.owner.query("update compensations set status = 'approved', approved_at = now()");
    for (const by of [accountant, manager, m.owner]) {
      const [newest] = (await inbox(by)).items;
      expect(newest).toMatchObject({ title: "وافقنا على تعويضك", text: `الطلب ${number}` });
    }
    expect(await seenBy(packing)).toEqual([]);
  });

  test("تغيير توقف على سؤال يصل من طلبه، وتغيير على شحنة معه يصل المندوب حتى يجيب", async () => {
    const number = await atDoor();
    const change = await service.must<{ id: number }>("POST", `shipments/${number}/changes`, {
      ...{ requestId: randomUUID(), kind: "note", value: "اتصل قبل أن تصل", reason: null },
    });
    expect(change).toBeTruthy();
    const told = { title: "تغيير على شحنة معك", what: "shipment", id: number };
    expect(brief(await courierInbox(courier))).toEqual([told]);
    const { rows } = await b.owner.query(
      "select id from shipment_changes order by id desc limit 1",
    );
    await b.owner.query(
      "update shipment_changes set status = 'stuck', trouble = 'unclear' where id = $1",
      [rows[0].id],
    );
    expect((await courierInbox(courier)).unread).toBe(0);
    const asked = { title: "تغيير طلبته يحتاج جوابك", what: "shipment", id: number };
    expect(await seenBy(service)).toEqual([asked]);
    expect(await seenBy(packing)).toEqual([]);
    await b.owner.query("update shipment_changes set status = 'withdrawn' where id = $1", [
      rows[0].id,
    ]);
    expect((await inbox(service)).unread).toBe(0);
  });

  test("آخر اليوم: كم وصل، مرة واحدة، لصاحب الحساب الذي وصل له شيء", async () => {
    await b.owner.query("update shipments set status_changed_at = now() - interval '3 days'");
    for (const number of [await m.create(), await m.create()]) {
      await m.put(number, "status = 'delivered', status_changed_at = now()");
    }
    const day = isoDayOf(new Date());
    await tellTheDay(b.db, new Date(`${day}T20:00:00+03:00`));
    expect(await seenBy(m.owner)).toEqual([]);
    for (const time of ["21:05", "21:20"]) {
      await tellTheDay(b.db, new Date(`${day}T${time}:00+03:00`));
    }
    const { items } = await inbox(m.owner);
    expect(items).toMatchObject([
      { text: "وصل إلى الزبائن: 2", opens: { what: "arrived_today", id: day } },
    ]);
    expect(await seenBy(m.stranger)).toEqual([]);
    expect(await seenBy(manager)).toEqual([]);
  });

  test("صلاحيات القاعدة هي صلاحيات merchant-team.ts لكل عمل", async () => {
    const used: MemberPower[] = [
      ...OPTIONAL_POWERS,
      "changes.request",
      "shipments.handover",
      "account.own",
    ];
    for (const job of MEMBER_JOBS) {
      for (const powers of [[], [...OPTIONAL_POWERS]]) {
        const { rows } = await b.owner.query(
          "select power from unnest($3::text[]) power where member_has($1, $2, power)",
          [job, powers, used],
        );
        const inCode = used.filter((power) =>
          memberCan({ job, powers: job === "owner" ? OPTIONAL_POWERS : powers }, power),
        );
        expect(rows.map(({ power }) => power).sort(), job).toEqual([...inCode].sort());
      }
    }
  });
});

describe("القراءة", () => {
  test("كل واحد يقرأ ما له، واحداً أو كل ما ظهر أمامه", async () => {
    for (let index = 0; index < 3; index += 1) {
      await failed(await m.create(), "wrong_number");
      await b.owner.query("update notices set read_at = null, kind = 'answer', data = $1", [
        { kind: "phone" },
      ]);
    }
    const { items, unread } = await inbox(service);
    expect(unread).toBe(3);
    const [newest, middle] = items;
    const read = (by: Device, id: number | undefined, andOlder: boolean) =>
      by.must<{ unread: number }>("POST", "notices/read", { id, andOlder });
    expect((await read(m.stranger, newest?.id, true)).unread).toBe(0);
    expect((await read(service, middle?.id, false)).unread).toBe(2);
    expect((await read(service, middle?.id, true)).unread).toBe(1);
    expect(await service.must("GET", "notices/unread")).toEqual({ unread: 1 });
    expect((await inbox(manager)).unread).toBe(3);

    const theirs = await m.query(b.shop2, "select id from notices");
    expect(theirs).toEqual([]);
    expect(await m.query(b.shop2, "update notices set read_at = now() returning id")).toEqual([]);
    const write = `insert into notices (member_id, merchant_id, kind, about, data)
      values (1, ${b.shop}, 'day', 'x', '{}')`;
    await expect(m.query(b.shop, write)).rejects.toMatchObject({ cause: { code: "42501" } });
    await expect(m.query(b.shop, "select token from push_devices")).resolves.toEqual([]);
    const settle = "select settle_notices('answer', 'x')";
    await expect(m.query(b.shop, settle)).rejects.toMatchObject({ cause: { code: "42501" } });
  });

  test("المندوب يرى ما له وحده، وموظف المخزن لا صندوق له", async () => {
    await b.must(courier, "POST", "/api/courier-app/reports", {
      ...{ requestId: randomUUID(), kind: "danger" },
      ...{ at: new Date().toISOString(), sentAt: new Date().toISOString() },
    });
    const { rows } = await b.owner.query("select id from courier_reports order by id desc limit 1");
    await b.owner.query("update courier_reports set answer = 'x', answered_at = now()");
    const { items } = await courierInbox(courier);
    expect(items).toMatchObject([{ opens: { what: "reports", id: String(rows[0].id) } }]);
    expect((await courierInbox(najafDriver)).items).toEqual([]);
    const byStore = await b.call(b.cookies.store, "GET", "/api/courier-app/notices");
    expect(byStore.statusCode).toBe(403);
  });

  test("ما مضى عليه شهران يُحذف", async () => {
    await failed(await m.create(), "wrong_number");
    await b.owner.query("update notices set at = now() - interval '61 days'");
    await cleanUp(b.db);
    expect((await b.owner.query("select id from notices")).rows).toEqual([]);
  });
});

describe("الهاتف", () => {
  const token = (name: string) => `${name}-${"x".repeat(30)}`;
  const register = (by: Device, name: string) =>
    by.must("PUT", "push-device", { token: token(name), platform: "android" });
  const sender = (answer: "sent" | "gone" = "sent") => {
    const sent: PushMessage[] = [];
    const push = {
      async send(message: PushMessage) {
        sent.push(message);
        return answer;
      },
    };
    return { sent, push };
  };
  const tokens = async () =>
    (await b.owner.query("select token from push_devices order by token")).rows.map(
      (row) => row.token,
    );

  test("يخرج مرة واحدة إلى هاتف صاحبه، وبلا اسم زبون ولا هاتف ولا مبلغ", async () => {
    await register(service, "service");
    await register(packing, "packing");
    const number = await m.create({ recipientName: "رنا جبار" });
    await failed(number, "wrong_number");
    const { sent, push } = sender();
    await Promise.all([sendNotices(b.db, push), sendNotices(b.db, push)]);
    await sendNotices(b.db, push);
    expect(sent).toMatchObject([
      { token: token("service"), title: "هاتف الزبون خطأ", data: { what: "shipment", id: number } },
    ]);
    expect(JSON.stringify(sent)).not.toMatch(/رنا|07705550121|45000/);
  });

  test("ما قُرئ أو قدُم لا يرن، وما لم يصل المزوّد يعود دوره", async () => {
    await failed(await m.create(), "wrong_number");
    const broken = { send: () => Promise.reject(new Error("no network")) };
    await expect(sendNotices(b.db, broken)).rejects.toThrow("no network");
    const again = sender();
    await sendNotices(b.db, again.push);
    expect(again.sent.length).toBe(1);

    await b.owner.query("update notices set pushed_at = null, at = now() - interval '2 hours'");
    const late = sender();
    await sendNotices(b.db, late.push);
    expect(late.sent).toEqual([]);
  });

  test("الهاتف لمن دخل منه آخراً، ويزول بالخروج وبإزالة التطبيق", async () => {
    await register(service, "shared");
    await register(packing, "shared");
    expect(await tokens()).toEqual([token("shared")]);
    await failed(await m.create(), "wrong_number");
    const { sent, push } = sender("gone");
    await sendNotices(b.db, push);
    expect(sent).toEqual([]);

    await register(service, "service");
    await b.owner.query("update notices set pushed_at = null");
    await sendNotices(b.db, push);
    expect(sent.length).toBe(1);
    expect(await tokens()).toEqual([token("shared")]);
    await packing.must("DELETE", "push-device");
    expect(await tokens()).toEqual([]);

    const put = (cookie: string) =>
      b.call(cookie, "PUT", "/api/courier-app/push-device", {
        ...{ token: token("courier"), platform: "ios" },
      });
    expect((await put(courier)).statusCode).toBe(200);
    expect((await put(b.cookies.store)).statusCode).toBe(403);
    expect(await tokens()).toEqual([token("courier")]);
    const leaving = await m.hire("viewer");
    await register(leaving.device, "leaving");
    await leaving.device.must("POST", "auth/logout");
    expect(await tokens()).toEqual([token("courier")]);
  });
});
