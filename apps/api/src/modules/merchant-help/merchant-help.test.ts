/** المساعدة في تطبيق التاجر. الحالة المرقمة من الحالات الخمس عشرة المتفق عليها لموظفي التاجر */
import { randomUUID } from "node:crypto";
import type {
  CaseDetail,
  OwnCompensation,
  OwnHelp,
  OwnProblemKind,
  OwnProblemSent,
  OwnShipment,
  OwnTicket,
  OwnTicketList,
  TicketDetail,
} from "@dahab/shared";
import { ownProblemOf } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";
import { resetMoney } from "../../../test/money.ts";
import { shipmentProblems } from "./shipment-help.ts";

let w: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let support: string;
let region: string;
let shop: number;
let storeId: number;
let owner: Device;
let ownerPhone: string;
let next = 7_860_000_000;
const phone = () => `0${next++}`;

beforeAll(async () => {
  w = await createBranchWork();
  app = createMerchantApp(w);
  support = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
  region = await w.signIn(await w.addPerson("region_manager", "region", { regionId: w.south.id }));
});
afterAll(() => w.close());
beforeEach(async () => {
  await resetMoney(w);
  await w.owner.query("delete from login_throttle");
  await w.owner.query("delete from rate_counters");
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
const hire = async (job: string, over: object = {}) => {
  const number = phone();
  const { id } = await owner.must<{ id: number }>("POST", "team", {
    ...{ fullName: `موظف ${job}`, phone: number, job, onlyOwn: false },
    ...{ storeIds: job === "accountant" ? [] : [storeId], code: await freshCode() },
    ...over,
  });
  return { id, device: await app.join(number) };
};
const shipped = (over: object = {}) => w.stored({ merchantId: shop, storeId, ...over });
const problem = (over: object) => ({
  ...{ requestId: randomUUID(), number: null, payoutId: null, isCourier: false, text: null },
  photoIds: [],
  ...over,
});
/** ومعه الصور التي تحتاجها مشكلته */
const report = async (his: Device, over: { problem: OwnProblemKind; [field: string]: unknown }) => {
  const photoIds: number[] = [];
  const needed = ownProblemOf(over.problem).photos?.atLeast ?? 0;
  while (photoIds.length < needed) photoIds.push(await his.photo());
  return his.must<OwnProblemSent>("POST", "tickets", problem({ photoIds, ...over }));
};
const refused = async (his: Device, over: object) =>
  (await his.call("POST", "tickets", problem(over))).statusCode;
const step = (his: Device, id: number, body: object) =>
  his.must<OwnTicket>("POST", `tickets/${id}/steps`, body);
const ticketsOf = async (his: Device) =>
  (await his.must<OwnTicketList>("GET", "tickets")).items.map(({ id }) => id);
const staffStep = (cookie: string, id: number, body: object) =>
  w.must(cookie, "POST", `/api/tickets/${id}/steps`, body);
const seenByStaff = (id: number, cookie = w.cookies.admin) =>
  w.must<TicketDetail>(cookie, "GET", `/api/tickets/${id}`);
const caseOf = async (id: number) =>
  w.must<CaseDetail>(w.cookies.admin, "GET", `/api/cases/${(await seenByStaff(id)).caseId ?? 0}`);

const helpOf = (by: Device, number: string) =>
  by.must<{
    existing: { problem: OwnProblemKind; id: number }[];
    problems: OwnProblemKind[];
    tickets: OwnTicketList["items"];
  }>("GET", `shipments/${number}/help`);
describe("البلاغات من ملف الشحنة", () => {
  test("اقتراحات الحالات العشر تراعي الاتجاه والتسليم الجزئي والفقد والقيد", () => {
    for (const status of ["new", "cancelled"] as const)
      expect(shipmentProblems(status, false, false)).toEqual(["other"]);
    for (const status of ["picked_up", "at_warehouse", "in_transit", "out_for_delivery"] as const) {
      const forward = shipmentProblems(status, false, false);
      expect(forward[0]).toBe("late");
      expect(forward).not.toContain("wrong_line");
      expect(forward[1]).toBe(status === "out_for_delivery" ? "person" : "damaged");
      expect(shipmentProblems(status, true, false)[1]).toBe("wrong_goods");
    }
    for (const status of ["delivered", "partially_delivered", "returned", "lost"] as const) {
      expect(shipmentProblems(status, false, true)).not.toContain("late");
      expect(shipmentProblems(status, false, true)[0]).toBe("wrong_line");
    }
    expect(shipmentProblems("partially_delivered", false, false)[0]).toBe("missing_piece");
    expect(shipmentProblems("returned", true, false)[0]).toBe("wrong_goods");
    expect(shipmentProblems("lost", false, false)).toEqual(["other", "person"]);
  });

  test("قبل الاستلام لا يظهر سوى طلب آخر مربوط بالشحنة ولا تُكشف شحنة غيره", async () => {
    const number = await shipped();
    expect((await helpOf(owner, number)).problems[0]).toBe("late");
    await w.owner.query("update shipments set status='new' where number=$1", [number]);
    expect(await helpOf(owner, number)).toEqual({ existing: [], problems: ["other"], tickets: [] });
    const { ticket } = await report(owner, {
      problem: "other",
      number,
      text: "متى يأتي مندوب الاستلام؟",
    });
    expect((await helpOf(owner, number)).existing).toEqual([{ problem: "other", id: ticket.id }]);
    expect((await helpOf(owner, number)).tickets).toMatchObject([
      { id: ticket.id, number, status: "open" },
    ]);
    const foreign = await w.stored();
    expect((await owner.call("GET", `shipments/${foreign}/help`)).statusCode).toBe(404);
    const { device } = await hire("packing");
    expect((await device.call("GET", `shipments/${number}/help`)).statusCode).toBe(403);
  });
  test("يرفض سبباً فات أوانه عند الحفظ ويعيد التذكرة السابقة إن ضاع ردها", async () => {
    const number = await shipped();
    const file = await owner.must<OwnShipment>("GET", `shipments/${number}`);
    const url = `tickets?statusChangedAt=${encodeURIComponent(file.statusChangedAt)}`;
    const body = problem({ problem: "late", number });
    const { ticket } = await owner.must<OwnProblemSent>("POST", url, body);
    await w.owner.query(
      "update shipments set status_changed_at = status_changed_at + interval '1 second' where number=$1",
      [number],
    );
    expect(
      (await owner.call("POST", url, problem({ problem: "other", number, text: "سؤال جديد" })))
        .statusCode,
    ).toBe(409);
    expect((await owner.must<OwnProblemSent>("POST", url, body)).ticket.id).toBe(ticket.id);
    expect(await ticketsOf(owner)).toEqual([ticket.id]);
  });
});
describe("يبلّغ عن مشكلة", () => {
  test("شحنة تأخرت: تصل الدعم بأولوية عالية، ومعها موعد ردنا", async () => {
    const number = await shipped();
    const { isNew, ticket } = await report(owner, { problem: "late", number });
    expect(isNew).toBe(true);
    expect(ticket).toMatchObject({
      ...{ title: "أين الشحنة ومتى تصل", status: "open", number, isReplied: false },
      ...{ steps: ["answer"], lines: [{ kind: "opened", note: "ضاعت أو تأخرت" }] },
    });
    expect(ticket.replyBy).not.toBeNull();
    expect(await seenByStaff(ticket.id, support)).toMatchObject({
      ...{ channel: "app", priority: "high", asker: "merchant", number },
    });
  });

  test("الطلب نفسه إذا وصل مرتين، أو كتبه زميله، يبقى طلباً واحداً", async () => {
    const number = await shipped();
    const body = problem({ problem: "late", number });
    const first = await owner.must<OwnProblemSent>("POST", "tickets", body);
    const again = await owner.must<OwnProblemSent>("POST", "tickets", body);
    expect(again).toMatchObject({ isNew: true, ticket: { id: first.ticket.id } });
    const { device } = await hire("customer_service");
    const same = await report(device, { problem: "late", number });
    expect(same).toMatchObject({ isNew: false, ticket: { id: first.ticket.id } });
    expect(await ticketsOf(owner)).toHaveLength(1);
  });

  test("شكوى ضاع ردها ثم أُرسلت بكلام آخر: لا تُفتح ثانية، ولا يضيع ما غيّره بلا أن يعرف", async () => {
    const body = problem({ problem: "person", text: "تأخر الرد" });
    const { ticket } = await owner.must<OwnProblemSent>("POST", "tickets", body);
    const again = await owner.must<OwnProblemSent>("POST", "tickets", body);
    expect(again.ticket.id).toBe(ticket.id);
    const changed = await owner.call("POST", "tickets", { ...body, text: "تأخر الرد ساعتين" });
    expect(changed.statusCode).toBe(409);
    expect(changed.json()).toMatchObject({ code: "request_reused" });
    expect(await ticketsOf(owner)).toEqual([ticket.id]);
  });

  test("الطلب نفسه ثلاث مرات في اللحظة نفسها يعيد الطلب المسجل", async () => {
    const body = problem({ problem: "late", number: await shipped() });
    const sent = await Promise.all(
      Array.from({ length: 3 }, () => owner.must<OwnProblemSent>("POST", "tickets", body)),
    );
    expect(new Set(sent.map(({ ticket }) => ticket.id)).size).toBe(1);
  });

  test("20 بلاغاً للموظف في اليوم، وما بعدها يُكتب في طلب مفتوح", async () => {
    const complain = () => refused(owner, { problem: "person", text: "تأخر الرد" });
    const first = await report(owner, { problem: "person", text: "تأخر الرد" });
    for (let sent = 1; sent < 20; sent++) expect(await complain()).toBe(200);
    expect(await complain()).toBe(429);
    await step(owner, first.ticket.id, { step: "answer", note: "ما زلت أنتظر", photoIds: [] });
    await w.owner.query("update tickets set created_at = created_at - interval '25 hours'");
    expect(await complain()).toBe(200);
  });

  test("التالفة مطالبة: تُفتح قضيتها في اللحظة نفسها، ونوعها حسب اتجاهها", async () => {
    const going = await shipped();
    const { ticket } = await report(owner, { problem: "damaged", number: going, text: "مكسورة" });
    expect(ticket).toMatchObject({ status: "in_case", replyBy: expect.any(String) });
    expect(await caseOf(ticket.id)).toMatchObject({
      ...{ kind: "damaged_at_door", number: going, openedByName: expect.any(String) },
    });
    const seen = () => owner.must<OwnTicket>("GET", `tickets/${ticket.id}`);
    await w.owner.query("update cases set due_at = now() - interval '3 days'");
    expect(await seen()).toMatchObject({ replyBy: null, isLate: true });
    await w.owner.query(
      "update cases set stage = 'waiting', waiting_for = 'merchant', waiting_since = now()",
    );
    expect(await seen()).toMatchObject({ replyBy: null, isLate: false });
    const back = await shipped();
    await w.confirmReturn(support, back);
    const returned = await report(owner, { problem: "missing_piece", number: back });
    expect(await caseOf(returned.ticket.id)).toMatchObject({ kind: "return_damaged" });
  });

  test("المطالبة المتأخرة لا تُرفض، وتقررها الإدارة", async () => {
    const number = await shipped();
    await w.owner.query(
      "update shipments set status_changed_at = now() - interval '31 days' where number = $1",
      [number],
    );
    const { ticket } = await report(owner, { problem: "damaged", number });
    expect(await caseOf(ticket.id)).toMatchObject({ level: 3 });
  });

  test("ما لم نستلمه بعد، وشحنة تاجر آخر، لا يُقبل عنهما طلب", async () => {
    const others = await w.stored();
    expect(await refused(owner, { problem: "late", number: others })).toBe(422);
    const mine = await shipped();
    await w.owner.query("update shipments set status = 'new' where number = $1", [mine]);
    expect(await refused(owner, { problem: "late", number: mine })).toBe(409);
  });
});

describe("من يبلّغ ومن يرى", () => {
  test("خدمة الزبائن تسأل عن التأخير، ولا تفتح مطالبة ولا تسأل عن المال", async () => {
    const number = await shipped();
    const { device } = await hire("customer_service");
    await report(device, { problem: "late", number });
    expect(await refused(device, { problem: "damaged", number })).toBe(403);
    expect(await refused(device, { problem: "wrong_line", number, text: "أقل" })).toBe(403);
    const { device: packer } = await hire("packing");
    expect(await refused(packer, { problem: "late", number })).toBe(403);
    const mayReport = async (by: Device) =>
      (await by.must<OwnShipment>("GET", `shipments/${number}`)).mayReport;
    expect([await mayReport(device), await mayReport(packer)]).toEqual([true, false]);
  });

  test("تذكرة عن المال لا تظهر لخدمة الزبائن، ويراها المحاسب الذي لا يرى الشحنات", async () => {
    const number = await shipped();
    await w.owner.query("delete from courier_days");
    await w.goOut(w.people.courier, number);
    await w.mustAct(w.cookies.courier, number, "deliver");
    const { device: accountant } = await hire("accountant");
    const { device: service } = await hire("customer_service");
    const asked = await report(accountant, {
      ...{ problem: "wrong_line", number, text: "المبلغ أقل بخمسة آلاف" },
    });
    expect(asked.ticket).toMatchObject({ title: "خلاف على مبلغ", number });
    expect(await ticketsOf(owner)).toEqual([asked.ticket.id]);
    expect(await ticketsOf(service)).toEqual([]);
    expect((await service.call("GET", `tickets/${asked.ticket.id}`)).statusCode).toBe(404);
    const mine = await helpOf(owner, number);
    expect(mine.existing).toEqual([{ problem: "wrong_line", id: asked.ticket.id }]);
    expect(mine.problems[0]).toBe("wrong_line");
    expect(mine.problems).not.toContain("late");
    expect(mine.tickets).toMatchObject([{ id: asked.ticket.id, number }]);
    expect(await helpOf(service, number)).toEqual({
      existing: [],
      problems: ["person", "other"],
      tickets: [],
    });
    expect((await accountant.call("GET", `shipments/${number}/help`)).statusCode).toBe(404);
    const file = await owner.must<OwnShipment>("GET", `shipments/${number}`);
    expect(
      (
        await service.call(
          "POST",
          `tickets?statusChangedAt=${encodeURIComponent(file.statusChangedAt)}`,
          problem({ problem: "late", number }),
        )
      ).statusCode,
    ).toBe(409);
    // وما ليس عن المال لا يراه المحاسب
    const late = await report(service, { problem: "late", number });
    expect(await ticketsOf(accountant)).toEqual([asked.ticket.id]);
    expect((await accountant.call("GET", `tickets/${late.ticket.id}`)).statusCode).toBe(404);
  });

  test("الشكوى يراها من كتبها وصاحب الحساب، ولا يراها من هي عليه", async () => {
    const number = await shipped();
    await w.owner.query("delete from courier_days");
    await w.goOut(w.people.courier, number);
    const { device: service } = await hire("customer_service");
    const { device: manager } = await hire("store_manager");
    const { ticket } = await report(service, {
      ...{ problem: "person", number, isCourier: true, text: "تكلم مع الزبون بغضب" },
    });
    expect(await ticketsOf(owner)).toEqual([ticket.id]);
    expect(await ticketsOf(manager)).toEqual([]);
    expect(await seenByStaff(ticket.id, support)).toMatchObject({
      about: { id: w.people.courier.id },
    });
    // لا نعرف على من هي، وقد تكون على من يقرأ تذاكر الفرع
    const unnamed = await report(owner, { problem: "person", text: "موظف الاستلام رفض العدّ" });
    const seen = await w.call(support, "GET", `/api/tickets/${unnamed.ticket.id}`);
    expect(seen.statusCode).toBe(404);
    expect(await seenByStaff(unnamed.ticket.id)).toMatchObject({ topic: "complaint" });
    const log = await owner.must<{ items: { text?: string }[] }>("GET", "team-log");
    expect(JSON.stringify(log)).not.toContain("شكوى");
  });

  test("ما سأل عنه الزبون يبقى بيننا وبينه", async () => {
    const number = await shipped();
    await w.must(support, "POST", "/api/tickets", {
      ...{ requestId: randomUUID(), asker: "customer", topic: "where_is", priority: null },
      ...{ number, merchantId: null, name: "علي", phone: "07701234567", aboutId: null },
      text: "متى تصل",
    });
    expect(await ticketsOf(owner)).toEqual([]);
  });
});

describe("الرد والإغلاق", () => {
  test("عدد المنتظر من كامل النطاق وأقدم ثلاثة أولاً ويخرج الطلب بعد الرد", async () => {
    const summary = (by: Device) =>
      by.must<{ waiting: number; solved: number; items: OwnTicketList["items"] }>(
        "GET",
        "tickets/attention",
      );
    expect(await summary(owner)).toEqual({ waiting: 0, solved: 0, items: [] });
    const ids: number[] = [];
    for (const action of ["solve", "ask", "ask", "ask", "ask"]) {
      const { ticket } = await report(owner, { problem: "late", number: await shipped() });
      await staffStep(support, ticket.id, { step: action, note: "نراجع بيانات الشحنة" });
      ids.push(ticket.id);
    }
    const waiting = await summary(owner);
    expect(waiting).toMatchObject({ waiting: 4, solved: 1 });
    expect(waiting.items.map((it) => it.id)).toEqual(ids.slice(1, 4));
    const { device: accountant } = await hire("accountant");
    expect(await summary(accountant)).toEqual({ waiting: 0, solved: 0, items: [] });
    const { device: packer } = await hire("packing");
    expect((await packer.call("GET", "tickets/attention")).statusCode).toBe(403);
    for (const id of ids.slice(1, 3))
      await step(owner, id, { step: "answer", note: "سأراجع الهاتف", photoIds: [] });
    const after = await summary(owner);
    expect(after).toMatchObject({ waiting: 2, solved: 1 });
    expect(after.items.map((it) => it.id)).toEqual([ids[3], ids[4], ids[0]]);
  });

  test("يقرأ ما كُتب له، ولا يصله ما بيننا", async () => {
    const number = await shipped();
    const { ticket } = await report(owner, { problem: "late", number });
    const { id } = ticket;
    await staffStep(support, id, { step: "note", note: "التاجر كثير السؤال" });
    await staffStep(support, id, { step: "ask", note: "هل رقم الزبون صحيح؟" });
    const asked = await owner.must<OwnTicket>("GET", `tickets/${id}`);
    expect(asked).toMatchObject({ status: "waiting", replyBy: null, steps: ["answer"] });
    expect(asked.lines.map(({ kind, byName }) => [kind, byName === null])).toEqual([
      ["opened", false],
      ["ask", true],
    ]);
    expect(JSON.stringify(asked)).not.toContain("كثير السؤال");

    const said = { step: "answer", note: "نعم صحيح", photoIds: [] };
    await step(owner, id, said);
    const twice = await step(owner, id, said);
    expect(twice.lines.filter(({ kind }) => kind === "answer")).toHaveLength(1);
    expect(twice).toMatchObject({ status: "open", isReplied: true });
  });

  test("رد ضاع جوابه وكتبنا بعده: إعادته لا تكرره، وقوله الكلام نفسه بعد أن رآه رد جديد", async () => {
    const { ticket } = await report(owner, { problem: "late", number: await shipped() });
    const seen = (one: OwnTicket) => one.lines.at(-1)?.id;
    const { id } = ticket;
    const answers = (one: OwnTicket) => one.lines.filter(({ kind }) => kind === "answer").length;
    const said = { step: "answer", note: "نعم", photoIds: [], sawLine: seen(ticket) };
    await step(owner, id, said);
    await staffStep(support, id, { step: "ask", note: "وهل العنوان صحيح؟" });
    const resent = await step(owner, id, said);
    expect(answers(resent)).toBe(1);
    expect(resent.status).toBe("waiting");
    const again = await step(owner, id, { ...said, sawLine: seen(resent) });
    expect(answers(again)).toBe(2);
    // نسخة لا ترسل ما رآه تبقى كما كانت
    const { sawLine: _, ...old } = said;
    expect(answers(await step(owner, id, old))).toBe(2);
  });

  test("تأكيد ضاع جوابه ثم فُتحت بعده: إعادته لا تغلقها ثانية", async () => {
    const { id } = (await report(owner, { problem: "late", number: await shipped() })).ticket;
    await staffStep(support, id, { step: "solve", note: "تصل غداً" });
    const solved = await owner.must<OwnTicket>("GET", `tickets/${id}`);
    const yes = { step: "confirm", rating: "good", note: null, sawLine: solved.lines.at(-1)?.id };
    await step(owner, id, yes);
    await step(owner, id, { step: "reopen", note: "لم تصل" });
    expect(await step(owner, id, yes)).toMatchObject({ status: "open" });
  });

  test("يؤكد ويقيّم، ثم يفتحها من جديد خلال سبعة أيام فقط", async () => {
    const number = await shipped();
    const { id } = (await report(owner, { problem: "late", number })).ticket;
    await staffStep(support, id, { step: "solve", note: "تصل غداً" });
    const closed = await step(owner, id, { step: "confirm", rating: "bad", note: "تأخر الرد" });
    expect(closed).toMatchObject({ status: "closed", rating: "bad", steps: ["reopen"] });
    const { views } = await w.must<{ views: { bad: number } }>(
      ...([w.cookies.admin, "GET", "/api/ticket-counts"] as const),
    );
    expect(views.bad).toBeGreaterThan(0);
    expect(await step(owner, id, { step: "reopen", note: "لم تصل" })).toMatchObject({
      status: "open",
    });
    await staffStep(support, id, { step: "solve", note: "وصلت" });
    await step(owner, id, { step: "confirm", rating: null, note: null });
    await w.owner.query("update tickets set closed_at = now() - interval '8 days' where id = $1", [
      id,
    ]);
    const late = await owner.call("POST", `tickets/${id}/steps`, {
      ...{ step: "reopen", note: "لم تصل أيضاً" },
    });
    expect(late.statusCode).toBe(409);
  });

  test("ما يضيفه والقضية مفتوحة يصل من يعمل عليها", async () => {
    const number = await shipped();
    const { id } = (await report(owner, { problem: "damaged", number })).ticket;
    await step(owner, id, { step: "answer", note: "عندي فاتورة الشراء", photoIds: [] });
    const { events } = await caseOf(id);
    expect(events.at(-1)).toMatchObject({ kind: "note", note: "عندي فاتورة الشراء" });
  });
});

/** مفقودة انتهت مدة البحث عنها، ووافقنا على تعويضها: 185,000 ناقص أجرتها */
async function compensated(codAmount = 185_000) {
  const number = await shipped({ codAmount });
  await w.mustAct(w.cookies.store, number, "report_missing", { note: "ليست في مكانها" });
  await w.owner.query(
    "update cases set created_at = now() - interval '121 hours' where closed_at is null",
  );
  await w.app.background.runNow("case_days");
  const { items } = await w.must<{ items: { id: number; number: string }[] }>(
    ...([w.cookies.admin, "GET", "/api/compensations?view=waiting"] as const),
  );
  const id = items.find((item) => item.number === number)?.id ?? 0;
  const counting = await owner.must<OwnCompensation>("GET", `compensations/${id}`);
  expect(counting).toMatchObject({ state: "counting", amount: null, answers: [] });
  await w.must(region, "POST", `/api/compensations/${id}/steps`, {
    ...{ step: "approve", note: "ضاعت بعهدتنا" },
  });
  return { id, number };
}
const answer = (his: Device, id: number, body: object) =>
  his.call("POST", `compensations/${id}/answer`, { note: null, ...body });
const available = async () => (await owner.must<{ available: number }>("GET", "money")).available;

describe("الرد على التعويض", () => {
  test("الحالة 13: مدير متجر حاول قبول تعويض 180,000، فيُرفض ويصل القرار إلى صاحب الحساب", async () => {
    const { device: manager } = await hire("store_manager");
    const { id, number } = await compensated();
    expect((await answer(manager, id, { answer: "accept" })).statusCode).toBe(403);
    // يراه، ويعرف من يجيب عنه
    const his = await manager.must<OwnHelp>("GET", "help");
    expect(his.decisions).toMatchObject([
      { id, amount: 180_000, answers: [], waitsForName: expect.any(String) },
    ]);
    const { decisions } = await owner.must<OwnHelp>("GET", "help");
    expect(decisions).toMatchObject([
      {
        ...{ id, number, state: "answer", amount: 180_000, why: "ضاعت بعهدتنا" },
        ...{ answers: ["accept", "object"], waitsForName: null },
      },
    ]);
    const accepted = await answer(owner, id, { answer: "accept" });
    expect(accepted.json()).toMatchObject({ state: "paid", paidAmount: 180_000 });
    expect(await available()).toBe(180_000);
    // ضغطة ثانية لا تدفع مرتين
    expect((await answer(owner, id, { answer: "accept" })).statusCode).toBe(200);
    expect(await available()).toBe(180_000);
    expect((await owner.must<OwnHelp>("GET", "help")).decisions).toEqual([]);
  });

  test("من لا يرى الأجرة لا يعرف مبلغ التعويض، ومن لا مطالبات له لا يراه", async () => {
    const { device: blind } = await hire("store_manager", {
      powers: ["claims.open"],
    });
    const { device: service } = await hire("customer_service");
    const { id } = await compensated();
    const seen = await blind.must<OwnCompensation>("GET", `compensations/${id}`);
    expect(seen).toMatchObject({ amount: null, paidAmount: null, state: "answer" });
    expect((await service.call("GET", `compensations/${id}`)).statusCode).toBe(403);
    expect((await service.must<OwnHelp>("GET", "help")).decisions).toEqual([]);
  });

  test("المحاسب يعترض بسبب مكتوب: يدخل ما وافقنا عليه، وينظر في الزيادة من لم يقرر", async () => {
    const { device: accountant } = await hire("accountant");
    const { id } = await compensated();
    expect((await answer(accountant, id, { answer: "object" })).statusCode).toBe(422);
    const objected = await answer(accountant, id, { answer: "object", note: "عندي فاتورة أعلى" });
    expect(objected.json()).toMatchObject({ state: "objected", amount: null, paidAmount: 180_000 });
    expect(await available()).toBe(180_000);
    await answer(accountant, id, { answer: "object", note: "عندي فاتورة أعلى" });
    const { rows } = await w.owner.query("select round from compensations where id = $1", [id]);
    expect(rows).toEqual([{ round: 1 }]);
    const steps = `/api/compensations/${id}/steps`;
    const same = await w.call(region, "POST", steps, { step: "approve", note: "كما هو" });
    expect(same.statusCode).toBe(403);
  });

  test("وُجدت بعد دفع تعويضها: يسترجعها من تطبيقه ويعود المبلغ، أو يحتفظ به", async () => {
    const back = await compensated();
    await answer(owner, back.id, { answer: "accept" });
    await w.scanAll(w.cookies.store, "stocktake", [back.number]);
    expect((await owner.must<OwnHelp>("GET", "help")).decisions).toMatchObject([
      { id: back.id, state: "found", answers: ["take_back", "keep"] },
    ]);
    const taken = await answer(owner, back.id, { answer: "take_back" });
    expect(taken.json()).toMatchObject({ state: "returned", answers: [] });
    expect(await w.get(back.number)).toMatchObject({
      ...{ status: "at_warehouse", direction: "return" },
    });
    expect(await available()).toBe(0);

    const kept = await compensated();
    await answer(owner, kept.id, { answer: "accept" });
    await w.scanAll(w.cookies.store, "stocktake", [kept.number]);
    expect((await answer(owner, kept.id, { answer: "keep" })).json()).toMatchObject({
      state: "paid",
    });
    expect(await available()).toBe(180_000);
    expect(await w.get(kept.number)).toMatchObject({ status: "lost" });
  });

  test("ملفاته الأربعة تنزل Excel وPDF، ولا تنزل لمن لا صلاحية له", async () => {
    const { id, number } = await compensated();
    const { ticket } = await report(owner, { problem: "late", number });
    const { device: service } = await hire("customer_service");
    for (const name of [
      ...["my-tickets?", `my-ticket?id=${ticket.id}&`],
      ...["my-compensations?", `my-compensation?id=${id}&`],
    ]) {
      for (const format of ["xlsx", "pdf"]) {
        const res = await owner.call("GET", `../exports/${name}format=${format}`);
        expect(res.statusCode, name + res.body.slice(0, 200)).toBe(200);
      }
      expect((await service.call("GET", `../exports/${name}format=xlsx`)).statusCode).toBe(403);
    }
  });

  test("تاجر آخر لا يرى التعويض ولا يجيب عنه", async () => {
    const { id } = await compensated();
    const otherPhone = phone();
    await openShop(otherPhone);
    const other = await app.join(otherPhone);
    expect((await other.call("GET", `compensations/${id}`)).statusCode).toBe(404);
    expect((await answer(other, id, { answer: "accept" })).statusCode).toBe(404);
  });
});
