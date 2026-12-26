import { randomUUID } from "node:crypto";
import {
  addDays,
  type ChangeKind,
  isoDayOf,
  type OwnShipment,
  type ShipmentChanges,
  type TicketDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp, type Device } from "../../../test/merchant-app.ts";

let b: BranchWork;
let app: ReturnType<typeof createMerchantApp>;
let owner: Device;
let service: Device;
let entry: Device;
let support: string;
const OWNER = "07801111111";
const tomorrow = addDays(isoDayOf(new Date()), 1);

beforeAll(async () => {
  b = await createBranchWork();
  await b.owner.query(
    `insert into work_rules (branch_id, rules) values (null, '{"opensAt": 0, "closesAt": 24}')`,
  );
  app = createMerchantApp(b);
  owner = await app.join(OWNER);
  const hire = async (job: string, phone: string) => {
    await owner.must("POST", "team", {
      ...{ fullName: job, phone, job, storeIds: [], onlyOwn: false },
    });
    return app.join(phone);
  };
  service = await hire("customer_service", "07823000001");
  entry = await hire("order_entry", "07823000002");
  support = await b.signIn(await b.addPerson("support", "branch", { branchId: b.najaf.id }));
});
afterAll(async () => {
  vi.restoreAllMocks();
  await b.close();
});

const read = (number: string, by = owner) => by.must<OwnShipment>("GET", `shipments/${number}`);
const send = (
  by: Device,
  number: string,
  kind: ChangeKind,
  value: string | null,
  over: object = {},
) =>
  by.call("POST", `shipments/${number}/changes`, {
    ...{ requestId: randomUUID(), kind, value, reason: null },
    ...over,
  });
const ask = async (...args: Parameters<typeof send>): Promise<OwnShipment> => {
  const res = await send(...args);
  if (res.statusCode !== 200) throw new Error(res.body);
  return res.json() as OwnShipment;
};
const wayOf = ({ options }: OwnShipment, kind: ChangeKind) =>
  options.find((option) => option.kind === kind)?.way;
const ours = (number: string) =>
  b.must<ShipmentChanges>(support, "GET", `/api/shipments/${number}/changes`);
const lastId = async (number: string): Promise<number> => {
  const [last] = (await ours(number)).items;
  if (!last) throw new Error("no change");
  return last.id;
};
const decide = async (number: string, accept: boolean, note: string, by = support) =>
  b.call(by, "POST", `/api/changes/${await lastId(number)}/decision`, { accept, note });
const codeFor = async (number: string, by = owner): Promise<string> => {
  await b.owner.query("delete from login_throttle where key like 'code:%'");
  const { tail } = await by.must<{ tail: string }>("POST", `shipments/${number}/change-code`);
  expect(tail).toBe(OWNER.slice(-2));
  return app.codeOf(OWNER);
};

describe("ما يُنفذ بطلب التاجر", () => {
  test("عنوان جديد يُكتب الآن باسم موظفه، ولا تخرج قبل أن يؤكده المخزن", async () => {
    const number = await b.stored();
    const sent = { requestId: randomUUID() };
    const after = await ask(service, number, "address", "قرب مدرسة الفرات", sent);
    expect(after).toMatchObject({
      address: "قرب مدرسة الفرات",
      changes: [
        {
          ...{ kind: "address", before: "قرب الجسر", after: "قرب مدرسة الفرات" },
          ...{ text: "ينتظر تأكيد الفرع", tone: "waiting", mayWithdraw: true },
        },
      ],
    });
    expect(after.steps.at(-1)).toMatchObject({
      title: "تغيرت بطلب",
      by: "customer_service",
    });
    expect((await ask(service, number, "address", "قرب مدرسة الفرات", sent)).changes).toHaveLength(
      1,
    );
    expect((await ours(number)).items).toHaveLength(1);
    expect((await b.goOut(b.people.courier, number)).ok).toBe(false);
    await b.must(b.cookies.store, "POST", `/api/changes/${await lastId(number)}/answer`, {
      ...{ trouble: null, note: null },
    });
    expect((await read(number)).changes).toEqual([]);
  });

  test("زيارة أخرى بعد تعثر: يختار يومها، والمندوب يؤكد", async () => {
    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    await b.accept(b.people.courier);
    await b.mustAct(b.cookies.courier, number, "fail_attempt", { reason: "no_answer" });
    const after = await ask(owner, number, "date", tomorrow);
    expect(after.postponedTo).toBe(tomorrow);
    expect(after.changes[0]?.text).toContain("المندوب");
    expect((await b.get(number)).events.at(-1)).toMatchObject({ type: "set_date" });
    const late = await send(owner, number, "date", addDays(tomorrow, 60));
    expect(late.statusCode).toBe(422);
  });

  test("الرقم الخطأ يخرج من «تحتاجك» عند تصحيحه، ويقرره موظف لأنها خرجت", async () => {
    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    await b.accept(b.people.courier);
    await b.mustAct(b.cookies.courier, number, "fail_attempt", { reason: "wrong_number" });
    expect(await read(number)).toMatchObject({ need: "phone" });
    const asked = await ask(owner, number, "phone", "07705550199");
    expect(asked).toMatchObject({
      ...{ need: null, recipientPhone: "07701234567" },
      changes: [{ after: "07705550199", text: expect.stringContaining("موظف") }],
    });
    expect((await decide(number, false, "الرقم الجديد لا يعمل")).statusCode).toBe(200);
    expect(await read(number)).toMatchObject({
      need: "phone",
      changes: [{ text: "لم يُقبل التغيير: الرقم الجديد لا يعمل", tone: "bad" }],
    });
    await ask(owner, number, "phone", "07705550198");
    expect((await decide(number, true, "اتصلت بالزبون")).statusCode).toBe(200);
    expect((await read(number)).recipientPhone).toBe("07705550198");
  });

  test("يتراجع قبل التأكيد فيعود القديم، ولا يتراجع بعده", async () => {
    const number = await b.stored();
    const { changes } = await ask(service, number, "address", "عنوان بالخطأ");
    const path = `shipments/${number}/changes/${changes[0]?.id}/withdraw`;
    expect((await entry.call("POST", path)).statusCode).toBe(403);
    expect(await service.must("POST", path)).toMatchObject({ address: "قرب الجسر", changes: [] });
    expect((await service.call("POST", path)).statusCode).toBe(409);
  });

  test("صححه موظفنا بعده: ينتهي التغيير، ولا يعود التاجر عن التصحيح", async () => {
    const number = await b.stored();
    const { changes } = await ask(service, number, "address", "عنوان ثانٍ");
    await ask(service, number, "note", "اتصل قبل الوصول");
    await b.must(b.cookies.admin, "PATCH", `/api/shipments/${number}`, {
      address: "عنوان صححه موظف",
    });
    const path = `shipments/${number}/changes/${changes[0]?.id}/withdraw`;
    expect((await service.call("POST", path)).statusCode).toBe(409);
    expect(await read(number)).toMatchObject({
      address: "عنوان صححه موظف",
      changes: [{ kind: "note" }],
    });
  });

  test("عنوان ناقص تراجع عن تغييره يبقى ناقصاً ويحتاج التاجر", async () => {
    const number = await b.stored();
    await b.goOut(b.people.courier, number);
    await b.accept(b.people.courier);
    await b.mustAct(b.cookies.courier, number, "fail_attempt", { reason: "address_problem" });
    expect((await read(number)).need).toBe("address");
    const { changes, need } = await ask(service, number, "address", "قرب السوق");
    expect(need).toBeNull();
    await service.must("POST", `shipments/${number}/changes/${changes[0]?.id}/withdraw`);
    expect(await read(number)).toMatchObject({ address: "قرب الجسر", need: "address" });
  });
});

describe("رمز صاحب الحساب", () => {
  test("المدفوعة: بلا رمز لا يتغير عنوانها، ورمز شحنة لا يصلح لأخرى ولا مرتين", async () => {
    const paid = { codAmount: 0, declaredValue: 60_000 };
    const number = await b.stored(paid);
    const other = await b.stored(paid);
    expect(wayOf(await read(number), "address")).toBe("owner_code");
    const bare = await send(service, number, "address", "قرب السوق الكبير");
    expect(bare.json()).toMatchObject({ code: "code_needed" });

    const code = await codeFor(number, service);
    expect((await send(service, other, "address", "قرب السوق", { code })).statusCode).toBe(422);
    const done = await ask(service, number, "address", "قرب السوق الكبير", { code });
    expect(done.address).toBe("قرب السوق الكبير");
    // أكده صاحب الحساب، فلا يتراجع عنه غيره
    expect(done.changes[0]?.mayWithdraw).toBe(false);
    expect((await read(number)).changes[0]?.mayWithdraw).toBe(true);
    expect((await send(service, number, "address", "مكان ثالث", { code })).statusCode).not.toBe(
      200,
    );
  });

  test("لا يصله الرمز: يصل موظفاً في تذكرة برقم الحساب، ولا يتغير شيء قبل قراره", async () => {
    const number = await b.stored({ codAmount: 0, declaredValue: 60_000 });
    const asked = await ask(owner, number, "address", "قرب الجامعة", { toStaff: true });
    expect(asked.address).toBe("قرب الجسر");
    expect((await b.goOut(b.people.courier, number)).ok).toBe(false);
    const { rows } = await b.owner.query<{ id: number }>(
      `select t.id from tickets t join shipments s on s.id = t.shipment_id where s.number = $1`,
      [number],
    );
    const ticket = () => b.must<TicketDetail>(support, "GET", `/api/tickets/${rows[0]?.id}`);
    expect(await ticket()).toMatchObject({ channel: "app", topic: "change", status: "open" });
    expect((await decide(number, true, "اتصلت بالرقم المثبت")).statusCode).toBe(200);
    expect(await ticket()).toMatchObject({ status: "solved" });
    expect(await read(number)).toMatchObject({
      ...{ address: "قرب الجامعة", changes: [{ text: "ينتظر تأكيد الفرع" }] },
    });
  });

  test("عنوان يذكر منطقة أخرى يراجعه موظف، لأن الأجرة قد تتغير", async () => {
    const number = await b.stored();
    expect((await ask(owner, number, "address", "الزبير، قرب الكراج")).address).toBe("قرب الجسر");
    const same = await ask(owner, number, "address", "العشار، قرب الكراج");
    expect(same.address).toBe("العشار، قرب الكراج");
  });

  test("التغيير الثالث في اليوم يقرره موظف، ولا ينفع الرمز", async () => {
    const number = await b.stored();
    await ask(owner, number, "note", "الباب الأسود");
    await ask(owner, number, "note", "الباب الأخضر");
    expect(wayOf(await read(number), "note")).toBe("staff");
    const third = await ask(owner, number, "note", "الباب الأبيض");
    expect(third).toMatchObject({ notes: "الباب الأخضر", changes: [{ after: "الباب الأبيض" }] });
  });
});

describe("الإيقاف", () => {
  test("بعد الاستلام طلب يقرره موظف، ثم ترجع إليه", async () => {
    const number = await b.stored();
    expect((await send(service, number, "cancel", null)).statusCode).toBe(403);
    const asked = await ask(owner, number, "cancel", null);
    expect(asked.changes).toMatchObject([{ kind: "cancel", mayWithdraw: true }]);
    expect((await decide(number, true, "أكد التاجر")).statusCode).toBe(200);
    expect(await read(number)).toMatchObject({ title: "راجعة إليك" });
    expect((await decide(number, true, "مرة ثانية")).statusCode).toBe(409);
  });

  test("تراجع قبل القرار فلا يبقى ما يُقرر، والمخزن لا يقرر", async () => {
    const number = await b.stored();
    const { changes } = await ask(owner, number, "cancel", null);
    expect((await decide(number, true, "نعم", b.cookies.store)).statusCode).toBe(403);
    await owner.must("POST", `shipments/${number}/changes/${changes[0]?.id}/withdraw`);
    expect((await decide(number, true, "نعم")).statusCode).toBe(409);
    expect((await read(number)).title).toBe("في المخزن");
  });
});

test("من لا يطلب تغييراً لا يرى أزراره، وغير المستلمة تُعدّل من صفحتها", async () => {
  const number = await b.stored();
  expect((await read(number, entry)).options).toEqual([]);
  expect((await send(entry, number, "note", "ملاحظة")).statusCode).toBe(403);
  expect((await read(number, service)).options.map(({ kind }) => kind)).toEqual([
    "date",
    "address",
    "note",
  ]);
  const fresh = await b.create();
  expect((await read(fresh)).options).toEqual([]);
  expect((await send(owner, fresh, "note", "ملاحظة")).json()).toMatchObject({ code: "edit_it" });
  expect(await ask(service, fresh, "note", "ملاحظة")).toMatchObject({ notes: "ملاحظة" });
});
