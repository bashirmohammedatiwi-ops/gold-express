/** إعلان الإدارة للتجار: لمن يصل، ومن يوافق عليه، وماذا يرى التاجر */
import type {
  Announcement,
  AudienceCount,
  NoticeList,
  PhoneMessage,
  WaitingAnnouncement,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import {
  createMerchantWork,
  type MerchantWork,
  OTHER_OWNER_PHONE,
  OWNER_PHONE,
} from "../../../test/merchant-work.ts";
import { sendMessages } from "./sender.ts";

const ALL = { regionId: null, branchId: null, audience: "all", merchantIds: [], byPhone: false };
const TEXT = { title: "دوام رمضان", text: "نستلم الطلبات من الواحدة ظهراً حتى الحادية عشرة ليلاً" };
let w: BranchWork;
let m: MerchantWork;
let second: string;
let najafManager: string;
let southManager: string;

beforeAll(async () => {
  w = await createBranchWork();
  m = await createMerchantWork(w);
  second = await w.signIn(await w.addPerson("hq_admin", "company"));
  najafManager = await w.signIn(
    await w.addPerson("branch_manager", "branch", { branchId: w.najaf.id }),
  );
  southManager = await w.signIn(
    await w.addPerson("region_manager", "region", { regionId: w.south.id }),
  );
  await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
    ...{ branchId: null, rules: { messagesFrom: 0, messagesUntil: 24 }, daysOff: null },
  });
});
afterAll(() => w.close());

const reach = (over: object = {}, cookie = w.cookies.admin) =>
  w.must<AudienceCount>(cookie, "POST", "/api/announcements/reach", { ...ALL, ...over });
const prepare = async (over: object = {}, cookie = w.cookies.admin): Promise<number> =>
  (await w.must<{ id: number }>(cookie, "POST", "/api/announcements", { ...ALL, ...TEXT, ...over }))
    .id;
const decide = (id: number, cookie: string, approve = true, note: string | null = null) =>
  w.call(cookie, "POST", `/api/announcements/${id}/decision`, { approve, note });
const list = async (cookie = w.cookies.admin) =>
  (await w.must<{ items: Announcement[] }>(cookie, "GET", "/api/announcements")).items;
const inbox = async (device = m.owner) =>
  (await device.must<NoticeList>("GET", "notices")).items.filter(
    ({ opens }) => opens.what === "announcement",
  );
const setModule = (enabled: boolean) =>
  w.must(w.cookies.admin, "PUT", "/api/modules/phone-messages/switch", {
    ...{ branchId: null, enabled, isReady: enabled },
  });

describe("لمن", () => {
  test("العدد قبل الكتابة: كل التجار، أو من أرسل، أو من لم يرسل، أو بأسمائهم", async () => {
    expect(await reach()).toEqual({ merchants: 2, people: 2, phones: 0 });
    await m.create();
    expect(await reach({ audience: "busy" })).toMatchObject({ merchants: 1 });
    expect(await reach({ audience: "quiet" })).toMatchObject({ merchants: 1 });
    expect(await reach({ merchantIds: [w.shop2] })).toMatchObject({ merchants: 1, people: 1 });
    expect(await reach({ byPhone: true })).toMatchObject({ phones: 2 });
  });

  test("مدير الفرع والإقليم لتجارهما وحدهم، والموصل بلا تجار", async () => {
    expect(await reach({}, najafManager)).toMatchObject({ merchants: 2 });
    expect(await reach({}, southManager)).toMatchObject({ merchants: 2 });
    expect(await reach({}, w.cookies.mosulManager)).toMatchObject({ merchants: 0 });
    expect(await reach({ merchantIds: [w.shop] }, w.cookies.mosulManager)).toMatchObject({
      merchants: 0,
    });
    for (const [over, status] of [
      [{ branchId: w.najaf.id }, 404],
      [{ regionId: w.south.id, branchId: w.najaf.id }, 422],
    ] as const) {
      const cookie = status === 404 ? w.cookies.mosulManager : w.cookies.admin;
      const res = await w.call(cookie, "POST", "/api/announcements/reach", { ...ALL, ...over });
      expect(res.statusCode).toBe(status);
    }
    const empty = await w.call(w.cookies.mosulManager, "POST", "/api/announcements", {
      ...{ ...ALL, ...TEXT },
    });
    expect(empty.json().fields).toHaveProperty("audience");
    const store = await w.call(w.cookies.store, "POST", "/api/announcements/reach", ALL);
    expect(store.statusCode).toBe(403);
  });
});

describe("شخصان", () => {
  test("من أعدّه لا يوافق عليه، والثاني يوافق مرة واحدة ولو ضغط اثنان معاً", async () => {
    const id = await prepare();
    expect((await decide(id, w.cookies.admin)).statusCode).toBe(403);
    expect(await inbox()).toEqual([]);
    const waiting = (cookie: string) =>
      w.must<WaitingAnnouncement[]>(cookie, "GET", "/api/announcements/waiting");
    expect(await waiting(w.cookies.admin)).toMatchObject([{ id, isMine: true }]);
    expect(await waiting(second)).toMatchObject([{ id, isMine: false }]);
    const both = await Promise.all([decide(id, second), decide(id, second)]);
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);

    const [notice, ...more] = await inbox();
    expect(more).toEqual([]);
    expect(notice).toMatchObject({ ...TEXT, isRead: false });
    expect(await inbox(m.stranger)).toHaveLength(1);
    expect((await list())[0]).toMatchObject({
      ...{ status: "approved", reach: { merchants: 2, people: 2, phones: 0 }, read: 0, sms: null },
      ...{ preparedByName: expect.any(String), decidedByName: expect.any(String) },
    });
    await m.owner.must("POST", "notices/read", { id: notice?.id, andOlder: false });
    expect((await list())[0]?.read).toBe(1);
    expect((await decide(id, w.cookies.admin, false)).statusCode).toBe(409);
  });

  test("يصل مدير المتجر، ولا يصل من يكتب الطلبات", async () => {
    const manager = await m.hire("store_manager", [await m.store("فرع الكرادة")]);
    const entry = await m.hire("order_entry", [await m.store("متجر الكتابة")]);
    const id = await prepare({ merchantIds: [w.shop], title: "سعر جديد" });
    expect((await decide(id, second)).statusCode).toBe(200);
    expect(await inbox(manager.device)).toHaveLength(1);
    expect(await inbox(entry.device)).toEqual([]);
    expect(await inbox(m.stranger)).toHaveLength(1);
    expect((await list())[0]).toMatchObject({ merchantNames: ["متجر ليان"] });
  });

  test("الرفض بسبب مكتوب، والسحب لمن أعدّه بلا سبب، ولا يصل أحداً", async () => {
    const before = (await inbox()).length;
    const id = await prepare();
    expect((await decide(id, second, false)).statusCode).toBe(422);
    expect((await decide(id, second, false, "الموعد خطأ")).statusCode).toBe(200);
    const mine = await prepare();
    expect((await decide(mine, w.cookies.admin, false)).statusCode).toBe(200);
    expect(await inbox()).toHaveLength(before);
    expect((await list()).slice(0, 2)).toMatchObject([
      { status: "refused", reach: null },
      { status: "refused", note: "الموعد خطأ" },
    ]);
  });

  test("إعلان فرع لا يراه فرع آخر ولا يقرره، ويوافق عليه مدير إقليمه", async () => {
    const id = await prepare({}, najafManager);
    expect(await list(w.cookies.mosulManager)).toEqual([]);
    expect((await decide(id, w.cookies.mosulManager)).statusCode).toBe(404);
    expect((await list(southManager))[0]).toMatchObject({ id, placeName: "النجف", isMine: false });
    expect((await decide(id, southManager)).statusCode).toBe(200);
  });
});

describe("على الهاتف أيضاً", () => {
  test("والرسائل مطفأة لا يُعدّ ولا يُوافق عليه", async () => {
    const res = await w.call(w.cookies.admin, "POST", "/api/announcements", {
      ...{ ...ALL, ...TEXT, byPhone: true },
    });
    expect(res.json().code).toBe("messages_off");
    await setModule(true);
    const id = await prepare({ byPhone: true });
    await setModule(false);
    expect((await decide(id, second)).json().code).toBe("messages_off");
    await setModule(true);
    await decide(id, w.cookies.admin, false);
  });

  test("رسالة لكل صاحب حساب إلا من أوقفها، والتنبيه يصل الجميع", async () => {
    const own = (stop: boolean) => m.stranger.must("PUT", "phone-messages", { stop });
    expect(await own(true)).toEqual({ isStopped: true });
    expect(await m.stranger.must("GET", "phone-messages")).toEqual({ isStopped: true });
    expect(await m.owner.must("GET", "phone-messages")).toEqual({ isStopped: false });
    const before = (await inbox(m.stranger)).length;
    const id = await prepare({ byPhone: true });
    expect((await decide(id, second)).statusCode).toBe(200);
    const sent: string[][] = [];
    await sendMessages(w.db, w.config, {
      send: async (phone, text) => {
        sent.push([phone, text]);
      },
    });
    expect(sent).toEqual([[OWNER_PHONE, `${TEXT.title}\n${TEXT.text}`]]);
    expect(sent.flat()).not.toContain(OTHER_OWNER_PHONE);
    expect(await inbox(m.stranger)).toHaveLength(before + 1);
    expect((await list())[0]).toMatchObject({
      ...{ id, reach: { phones: 1 }, sms: { sent: 1, failed: 0 } },
    });
    const log = await w.must<{ items: PhoneMessage[] }>(
      ...([w.cookies.admin, "GET", `/api/messages?announcementId=${id}`] as const),
    );
    expect(log.items).toMatchObject([
      { merchantName: "متجر ليان", moment: null, shipmentNumber: null, status: "sent" },
    ]);
    await own(false);
  });

  test("رمز الدخول يصل من أوقف رسائلنا: هو من طلبه", async () => {
    await m.owner.must("PUT", "phone-messages", { stop: true });
    await w.owner.query("delete from login_throttle where key like 'code:%'");
    await m.owner.must("POST", "owner-code");
    expect(m.app.codeOf(OWNER_PHONE)).toMatch(/^\d{6}$/);
  });

  test("والقسم مطفأ لا يظهر في حسابه", async () => {
    await setModule(false);
    expect(await m.owner.must("GET", "phone-messages")).toEqual({ isStopped: null });
  });
});
