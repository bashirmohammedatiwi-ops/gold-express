import {
  type Case,
  notesOf,
  type RemitBranch,
  type RemitPlan,
  type TransferDetail,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { balances, putInBox, resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let cashier: Person;
let colleague: Person;
let treasurer: Person;
let stock: Person;
let supervisor: Person;
const as: Record<
  "cashier" | "colleague" | "treasurer" | "treasurer2" | "stock" | "supervisor" | "manager",
  string
> = {} as never;

beforeAll(async () => {
  w = await createBranchWork();
  const inBasra = { branchId: w.basra.id };
  cashier = await w.addPerson("accountant", "branch", inBasra);
  colleague = await w.addPerson("accountant", "branch", inBasra);
  stock = await w.addPerson("operations", "branch", inBasra);
  supervisor = await w.addPerson("supervisor", "branch", inBasra);
  treasurer = await w.addPerson("accountant", "company");
  as.cashier = await w.signIn(cashier);
  as.colleague = await w.signIn(colleague);
  as.stock = await w.signIn(stock);
  as.supervisor = await w.signIn(supervisor);
  as.treasurer = await w.signIn(treasurer);
  as.treasurer2 = await w.signIn(await w.addPerson("accountant", "company"));
  as.manager = w.cookies.manager;
});
beforeEach(() => resetMoney(w));
afterAll(() => w.close());

const post = (cookie: string, path: string, body?: object) =>
  w.call(cookie, "POST", `/api/${path}`, body);
const get = (cookie: string, id: number) =>
  w.must<TransferDetail>(cookie, "GET", `/api/cash-transfers/${id}`);
const approveRemit = async (): Promise<TransferDetail> =>
  (await post(as.manager, "cash-transfers", { kind: "remit", branchId: w.basra.id })).json();
const count = async (cookie: string, id: number, amount: number): Promise<TransferDetail> =>
  (await post(cookie, `cash-transfers/${id}/count`, { notes: notesOf(amount) })).json();
const receive = async (cookie: string, id: number, amount: number): Promise<TransferDetail> =>
  (await post(cookie, `cash-transfers/${id}/receive`, { notes: notesOf(amount) })).json();
const parcel = () => ({
  seal: "S-1042",
  carrierId: w.people.courier.id,
  witnessIds: [stock.id, supervisor.id],
});
/** يختم ويؤكد الشاهدان ويخرج النقد */
async function dispatch(id: number): Promise<TransferDetail> {
  await post(as.cashier, `cash-transfers/${id}/parcel`, parcel());
  await post(as.stock, `cash-transfers/${id}/witness`);
  await post(as.supervisor, `cash-transfers/${id}/witness`);
  return (await post(as.cashier, `cash-transfers/${id}/send`)).json();
}
const openCases = async () =>
  (await w.must<{ items: Case[] }>(w.cookies.admin, "GET", "/api/cases?open=true")).items;

describe("المطلوب من كل الفروع", () => {
  const all = (cookie: string) => w.must<RemitBranch[]>(cookie, "GET", "/api/remit-branches");

  test("ما فوق الحد أولاً، بأرقام كل فرع، ومخفي عمّن سيعدّ", async () => {
    await putInBox(w, cashier.id, w.basra.id, 16_000_000);
    await w.must(w.cookies.admin, "PUT", "/api/work-rules", {
      branchId: w.basra.id,
      rules: { operatingFloat: 1_000_000 },
      daysOff: null,
    });
    const remit = await approveRemit();
    const [first, ...others] = await all(w.cookies.admin);
    expect(first).toMatchObject({
      branchId: w.basra.id,
      boxes: 16_000_000,
      required: 15_000_000,
      isOverLimit: true,
      open: { id: remit.id, status: "approved" },
      lastSentAt: null,
    });
    expect(others.length).toBeGreaterThan(1);
    expect(others.every(({ required }) => required === 0)).toBe(true);
    expect(await all(as.treasurer)).toContainEqual(
      expect.objectContaining({ branchId: w.basra.id, boxes: null, required: null }),
    );
    expect(await all(as.manager)).toHaveLength(1);
    expect((await w.call(as.stock, "GET", "/api/remit-branches")).statusCode).toBe(403);
  });
});

describe("توريد الفرع", () => {
  test("يعدّ المحاسب قبل أن يرى المطلوب، ويبقى في الفرع رصيد التشغيل", async () => {
    await putInBox(w, cashier.id, w.basra.id, 4_500_000);
    const remit = await approveRemit();
    expect(remit).toMatchObject({ status: "approved", required: null });
    expect(
      await w.must<RemitPlan>(as.cashier, "GET", `/api/remit-plan?branchId=${w.basra.id}`),
    ).toMatchObject({ sums: null, required: null });
    const counted = await count(as.cashier, remit.id, 4_000_000);
    expect(counted).toMatchObject({
      status: "counted",
      required: 4_000_000,
      sums: { boxes: 4_500_000, own: 4_500_000, float: 500_000, payouts: 0, flagged: 0 },
    });
    expect(counted.actions).not.toContain("send");

    expect(await dispatch(remit.id)).toMatchObject({ status: "sent", sent: 4_000_000 });
    expect(await balances(w)).toMatchObject({ cash_box: 500_000, cash_in_transit: 4_000_000 });

    expect(await get(as.treasurer, remit.id)).toMatchObject({
      sent: null,
      required: null,
      sendCounts: [],
      actions: ["receive"],
    });
    const arrived = await receive(as.treasurer, remit.id, 4_000_000);
    expect(arrived).toMatchObject({ status: "received", received: 4_000_000, caseIds: [] });
    const after = await balances(w);
    expect(after.cash_in_transit).toBeUndefined();
    expect(after.cash_box).toBe(4_500_000);
  });

  test("وصل ناقصاً: يُسجل ما وصل، والفرق قضية على المرسل، ويشهد غير المستلم", async () => {
    await putInBox(w, cashier.id, w.basra.id, 4_500_000);
    const { id } = await approveRemit();
    await count(as.cashier, id, 4_000_000);
    await dispatch(id);
    const first = await receive(as.treasurer, id, 3_950_000);
    expect(first).toMatchObject({ status: "sent", sent: 4_000_000, actions: ["receive"] });
    expect(
      (await post(as.treasurer, `cash-transfers/${id}/accept`, { note: null })).statusCode,
    ).toBe(403);
    await receive(as.treasurer, id, 3_950_000);
    expect((await get(as.treasurer, id)).actions).toEqual([]);
    const ended = (
      await post(as.treasurer2, `cash-transfers/${id}/accept`, { note: "الختم سليم" })
    ).json();
    expect(ended).toMatchObject({ status: "received", received: 3_950_000 });
    expect(await balances(w)).toMatchObject({ difference: 50_000, cash_box: 4_450_000 });
    expect(await openCases()).toMatchObject([
      { kind: "cash_shortage", value: 50_000, heldByName: ended.senderName, transferId: id },
    ]);
  });

  test("عدّ المرسل أقل من المطلوب: يخرج ما عدّه، والفرق قضية قبل الإرسال", async () => {
    await putInBox(w, cashier.id, w.basra.id, 4_500_000);
    const { id } = await approveRemit();
    await count(as.cashier, id, 3_980_000);
    await dispatch(id);
    expect(await balances(w)).toMatchObject({
      cash_in_transit: 3_980_000,
      difference: 20_000,
      cash_box: 500_000,
    });
    expect(await openCases()).toMatchObject([{ kind: "cash_shortage", value: 20_000 }]);
  });

  test("وصل زائداً: الزيادة أمانة، ولا تُنسب لأحد", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_500_000);
    const { id } = await approveRemit();
    await count(as.cashier, id, 1_000_000);
    await dispatch(id);
    await receive(as.treasurer, id, 1_005_000);
    await post(as.treasurer2, `cash-transfers/${id}/accept`, { note: null });
    expect(await balances(w)).toMatchObject({ customer_deposit: 5000, cash_box: 1_505_000 });
  });

  test("كل عدّ محفوظ، والعدّ الجديد يبطل الختم وتأكيد الشاهدين", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_500_000);
    const { id } = await approveRemit();
    await count(as.cashier, id, 900_000);
    await post(as.cashier, `cash-transfers/${id}/parcel`, parcel());
    await post(as.stock, `cash-transfers/${id}/witness`);
    const again = await count(as.cashier, id, 1_000_000);
    expect(again.sendCounts.map(({ total }) => total)).toEqual([900_000, 1_000_000]);
    expect(again).toMatchObject({ seal: null, witnesses: [] });
    expect((await post(as.cashier, `cash-transfers/${id}/send`)).statusCode).toBe(403);
  });

  test("تحرك الصندوق بعد العدّ، فيُعدّ من جديد", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_500_000);
    const { id } = await approveRemit();
    await count(as.cashier, id, 1_000_000);
    await putInBox(w, cashier.id, w.basra.id, 50_000);
    expect(await dispatch(id)).toMatchObject({ code: "box_moved" });
  });

  test("الأدوار: لا يعتمد من يعدّ، ولا يشهد من يعدّ أو يحمل، ولا يستلم المرسل", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_500_000);
    const remit = { kind: "remit", branchId: w.basra.id };
    expect((await post(as.cashier, "cash-transfers", remit)).statusCode).toBe(403);
    expect((await post(w.cookies.mosulManager, "cash-transfers", remit)).statusCode).toBe(422);
    const { id } = await approveRemit();
    expect((await post(as.manager, "cash-transfers", remit)).json().code).toBe("remit_open");
    expect((await post(as.treasurer, `cash-transfers/${id}/count`, { notes: {} })).statusCode).toBe(
      403,
    );
    await count(as.cashier, id, 1_000_000);
    for (const witnessIds of [
      [stock.id, stock.id],
      [stock.id],
      [stock.id, cashier.id],
      [stock.id, w.people.courier.id],
    ]) {
      const res = await post(as.cashier, `cash-transfers/${id}/parcel`, {
        ...parcel(),
        witnessIds,
      });
      expect(res.statusCode).toBe(422);
    }
    expect((await post(as.colleague, `cash-transfers/${id}/parcel`, parcel())).statusCode).toBe(
      403,
    );
    await dispatch(id);
    expect((await post(as.cashier, `cash-transfers/${id}/receive`, { notes: {} })).statusCode).toBe(
      403,
    );
    expect(
      (await post(as.colleague, `cash-transfers/${id}/receive`, { notes: {} })).statusCode,
    ).toBe(403);
    expect(
      (await w.call(w.cookies.mosulManager, "GET", `/api/cash-transfers/${id}`)).statusCode,
    ).toBe(404);
  });

  test("لا يُورَّد ما يلزم الفرع، ولا يُطلب من محاسب أكثر مما في صندوقه", async () => {
    await putInBox(w, cashier.id, w.basra.id, 300_000);
    const { id } = await approveRemit();
    expect(await count(as.cashier, id, 100_000)).toMatchObject({ code: "nothing_to_send" });
    await putInBox(w, colleague.id, w.basra.id, 900_000);
    expect(await count(as.cashier, id, 300_000)).toMatchObject({ required: 300_000 });
  });
});

describe("التمويل وتسليم الصندوق", () => {
  test("الإدارة تأمر، ومحاسبها يعدّ المبلغ نفسه، والفرع يعدّ قبل أن يراه", async () => {
    await putInBox(w, treasurer.id, null, 1_000_000);
    const order = { kind: "fund", branchId: w.basra.id, amount: 600_000 };
    expect((await post(as.manager, "cash-transfers", order)).statusCode).toBe(403);
    const { id } = (await post(w.cookies.admin, "cash-transfers", order)).json();
    await count(as.treasurer, id, 500_000);
    const pack = async () => {
      const { candidates, carriers } = await get(as.treasurer, id);
      return {
        seal: "S-77",
        carrierId: carriers[0]?.id,
        witnessIds: candidates.map((person) => person.id).slice(0, 2),
      };
    };
    const confirmAll = () =>
      w.owner.query("update cash_transfer_witnesses set confirmed_at = now()");
    await post(as.treasurer, `cash-transfers/${id}/parcel`, await pack());
    await confirmAll();
    const send = () => post(as.treasurer, `cash-transfers/${id}/send`);
    expect((await send()).json().code).toBe("count_differs");
    await count(as.treasurer, id, 600_000);
    await post(as.treasurer, `cash-transfers/${id}/parcel`, await pack());
    await confirmAll();
    expect((await send()).json().status).toBe("sent");
    expect(await get(as.cashier, id)).toMatchObject({ sent: null, required: null });
    expect(await receive(as.cashier, id, 600_000)).toMatchObject({ status: "received" });
    const { rows } = await w.owner.query(
      "select balance from accounts where kind = 'cash_box' and user_id = $1",
      [cashier.id],
    );
    expect(Number(rows[0].balance)).toBe(600_000);
  });

  test("زميل يستلم الصندوق كله بعدّه هو، بلا ختم ولا شهود", async () => {
    await putInBox(w, cashier.id, w.basra.id, 250_000);
    const hand = async (receiverId: string) =>
      post(as.cashier, "cash-handovers", { receiverId, notes: notesOf(250_000) });
    const receivers = await w.must<{ id: string }[]>(
      as.cashier,
      "GET",
      "/api/cash-handovers/receivers",
    );
    const ids = receivers.map(({ id }) => id);
    expect(ids).toContain(colleague.id);
    expect(ids).not.toContain(cashier.id);
    expect(ids).not.toContain(stock.id);
    expect((await hand(stock.id)).statusCode).toBe(422);
    expect((await hand(cashier.id)).statusCode).toBe(422);
    const { id, actions } = (await hand(colleague.id)).json();
    expect(actions).toContain("send");
    await post(as.cashier, `cash-transfers/${id}/send`);
    expect((await get(as.colleague, id)).sent).toBeNull();
    expect(await receive(as.colleague, id, 250_000)).toMatchObject({ status: "received" });
  });

  test("ما لم يخرج يُلغى بسبب، وما خرج لا يُلغى", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_500_000);
    const first = await approveRemit();
    const cancel = (id: number) => post(as.manager, `cash-transfers/${id}/cancel`, { note: "غداً" });
    expect((await cancel(first.id)).json().status).toBe("cancelled");
    const { id } = await approveRemit();
    await count(as.cashier, id, 1_000_000);
    await dispatch(id);
    expect((await cancel(id)).statusCode).toBe(403);
  });

  test("فرع أُغلق لا يُؤمر له بنقد ولا منه", async () => {
    await w.owner.query("update branches set is_active = false where id = $1", [w.mosul.id]);
    for (const over of [{ kind: "fund", amount: 100_000 }, { kind: "remit" }]) {
      const order = { branchId: w.mosul.id, amount: null, ...over };
      const refused = await post(w.cookies.admin, "cash-transfers", order);
      expect(refused.json(), over.kind).toMatchObject({ fields: { branchId: "الفرع مغلق" } });
    }
    await w.owner.query("update branches set is_active = true where id = $1", [w.mosul.id]);
  });

  test("إعادة حفظ الطرد نفسه لا تمحو شهادة سبقت الطلب أو تزامنت معه", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_500_000);
    const { id } = await approveRemit();
    await count(as.cashier, id, 1_000_000);
    const path = `cash-transfers/${id}`;
    await post(as.cashier, `${path}/parcel`, parcel());
    await post(as.stock, `${path}/witness`);
    const first = await get(as.cashier, id);
    const confirmed = first.witnesses.find(({ id }) => id === stock.id)?.confirmedAt;
    expect(confirmed).toBeTruthy();
    const retry = await post(as.cashier, `${path}/parcel`, parcel());
    expect(retry.json().witnesses).toEqual(first.witnesses);
    expect(retry.json().actions).not.toContain("send");

    const both = await Promise.all([
      post(as.supervisor, `${path}/witness`),
      post(as.cashier, `${path}/parcel`, { ...parcel(), witnessIds: [supervisor.id, stock.id] }),
    ]);
    expect(both.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    const ready = await get(as.cashier, id);
    expect(ready.witnesses.find(({ id }) => id === stock.id)?.confirmedAt).toBe(confirmed);
    expect(ready.actions).toContain("send");
    expect((await post(as.cashier, `${path}/send`)).statusCode).toBe(200);
    expect(await balances(w)).toMatchObject({ cash_box: 500_000, cash_in_transit: 1_000_000 });
    expect((await receive(as.treasurer, id, 1_000_000)).status).toBe("received");
    const after = await balances(w);
    expect(after.cash_box).toBe(1_500_000);
    expect(after.cash_in_transit).toBeUndefined();
  });

  test.each(["الختم", "الحامل", "أحد الشاهدين"])(
    "تبديل %s وحده يبطل الشهادتين ويمنع خروج النقد",
    async (field) => {
      await putInBox(w, cashier.id, w.basra.id, 1_500_000);
      const { id } = await approveRemit();
      await count(as.cashier, id, 1_000_000);
      const path = `cash-transfers/${id}`;
      await post(as.cashier, `${path}/parcel`, parcel());
      await post(as.stock, `${path}/witness`);
      await post(as.supervisor, `${path}/witness`);
      expect((await get(as.cashier, id)).actions).toContain("send");
      const updated = parcel();
      if (field === "الختم") updated.seal = "S-1043";
      if (field === "الحامل") updated.carrierId = w.people.courier2.id;
      if (field === "أحد الشاهدين") {
        const other = await w.addPerson("operations", "branch", { branchId: w.basra.id });
        updated.witnessIds = [stock.id, other.id];
      }
      const changed = await w.must<TransferDetail>(
        as.cashier,
        "POST",
        `/api/${path}/parcel`,
        updated,
      );
      expect(changed).toMatchObject({
        seal: updated.seal,
        carrierName: changed.carriers.find((person) => person.id === updated.carrierId)?.name,
        witnesses: expect.arrayContaining(
          updated.witnessIds.map((id) => expect.objectContaining({ id, confirmedAt: null })),
        ),
      });
      expect((await post(as.cashier, `${path}/send`)).statusCode).toBe(403);
      const after = await balances(w);
      expect(after.cash_box).toBe(1_500_000);
      expect(after.cash_in_transit).toBeUndefined();
    },
  );

  test("ضغطتان معاً ترسلان مرة واحدة", async () => {
    await putInBox(w, cashier.id, w.basra.id, 1_500_000);
    const { id } = await approveRemit();
    await count(as.cashier, id, 1_000_000);
    await post(as.cashier, `cash-transfers/${id}/parcel`, parcel());
    await post(as.stock, `cash-transfers/${id}/witness`);
    await post(as.supervisor, `cash-transfers/${id}/witness`);
    const both = await Promise.all([1, 2].map(() => post(as.cashier, `cash-transfers/${id}/send`)));
    expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([200, 403]);
    expect(await balances(w)).toMatchObject({ cash_in_transit: 1_000_000 });
  });
});
