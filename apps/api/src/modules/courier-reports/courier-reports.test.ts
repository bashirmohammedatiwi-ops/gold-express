import { randomUUID } from "node:crypto";
import type {
  BranchAlert,
  CaseDetail,
  CashClosing,
  CourierAppDay,
  CourierReport,
  OwnReport,
} from "@dahab/shared";
import { notesOf } from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { resetMoney } from "../../../test/money.ts";
import type { Person } from "../../../test/world.ts";

let w: BranchWork;
let courier: Person;
beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
});
beforeEach(async () => {
  await w.owner.query("delete from courier_reports");
  await resetMoney(w);
});
afterAll(() => w.close());

const nameOf = ({ phone }: Person) => `courier ${phone}`;
const now = () => new Date().toISOString();
const bodyOf = (kind: string, about: object = {}) => ({
  ...{ requestId: randomUUID(), kind, at: now(), sentAt: now() },
  ...about,
});
const send = (body: object, cookie = w.cookies.courier) =>
  w.must<OwnReport>(cookie, "POST", "/api/courier-app/reports", body);
const waiting = (cookie = w.cookies.manager) =>
  w.must<CourierReport[]>(cookie, "GET", `/api/courier-reports?branchId=${w.basra.id}`);
const answer = (id: number, cookie = w.cookies.manager) =>
  w.call(cookie, "POST", `/api/courier-reports/${id}/answer`, { answer: "أنا قادم إليك" });
const caseOf = ({ caseId }: OwnReport) =>
  w.must<CaseDetail>(w.cookies.manager, "GET", `/api/cases/${caseId}`);
const myDay = () => w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day");
const alerts = async () =>
  (
    await w.must<BranchAlert[]>(
      w.cookies.manager,
      "GET",
      `/api/branch-alerts?branchId=${w.basra.id}`,
    )
  ).find(({ kind }) => kind === "courier_reports");

describe("حادث أو خطر", () => {
  test("يفتح قضيته فوراً، والموقع يلحقه، ويبقى أمام الفرع حتى يرد", async () => {
    const body = bodyOf("danger");
    const sent = await send(body);
    expect(sent).toMatchObject({ hasLocation: false, answer: null });
    expect(await caseOf(sent)).toMatchObject({
      kind: "courier_in_danger",
      heldByName: nameOf(courier),
    });
    // وصل موقعه بعده، ثم أعاد هاتفه الإرسال بموقع آخر
    expect(await send({ ...body, lat: 30.5, lng: 47.8 })).toMatchObject({ hasLocation: true });
    await send({ ...body, lat: 1, lng: 1 });
    const [report, more] = await waiting();
    expect(more).toBeUndefined();
    expect(report).toMatchObject({ lat: 30.5, lng: 47.8, courierPhone: courier.phone });
    expect(await alerts()).toMatchObject({
      count: 1,
      first: [{ label: `${nameOf(courier)}: حادث أو خطر عليّ` }],
    });

    expect((await answer(report?.id ?? 0)).statusCode).toBe(200);
    expect(await waiting()).toEqual([]);
    expect(await alerts()).toBeUndefined();
    expect((await answer(report?.id ?? 0)).statusCode).toBe(404);
    expect((await caseOf(sent)).events.at(-1)).toMatchObject({ note: "رد عليه: أنا قادم إليك" });
  });

  test("يقرأ الرد في هاتفه. والثاني في يومه يُكتب في القضية نفسها", async () => {
    const first = await send(bodyOf("vehicle"));
    const second = await send(bodyOf("vehicle"));
    expect(second.caseId).toBe(first.caseId);
    expect((await myDay()).reports).toHaveLength(2);
    const [report] = await waiting();
    await answer(report?.id ?? 0);
    const told = await w.must<CourierReport[]>(
      w.cookies.manager,
      "GET",
      `/api/courier-reports?caseId=${first.caseId}`,
    );
    expect(told.map((one) => one.answer)).toEqual(["أنا قادم إليك", null]);
  });

  test("سُجل بلا إنترنت: وقته من ساعة الهاتف نفسها، ولو كانت خطأ", async () => {
    const at = "2020-01-01T10:00:00.000Z";
    const sentAt = "2020-01-01T10:30:00.000Z";
    const { at: happened } = await send({ ...bodyOf("danger"), at, sentAt });
    const minutes = (Date.now() - Date.parse(happened)) / 60_000;
    expect(Math.round(minutes)).toBe(30);
  });
});

describe("شحنة مفقودة", () => {
  test("تصير قيد البحث، ولا تُفتح لها قضيتان", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    const sent = await send(bodyOf("lost", { number }));
    expect(await caseOf(sent)).toMatchObject({ kind: "missing", number });
    expect((await myDay()).missing).toMatchObject([{ number }]);
    expect(await send(bodyOf("lost", { number }))).toMatchObject({ caseId: sent.caseId });
    expect(await waiting()).toEqual([]);
  });

  test("سُلّمت قبل أن يصل البلاغ، أو ليست في فرعه: يبقى أمام المشرف بلا قضية", async () => {
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.accept(courier);
    await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
    expect(await send(bodyOf("lost", { number }))).toMatchObject({ caseId: null });
    expect(await send(bodyOf("lost", { number: "9999999999" }))).toMatchObject({ caseId: null });
    expect((await waiting()).map((one) => one.number)).toEqual([number, "9999999999"]);
  });
});

describe("نقد مفقود", () => {
  /** سلّم شحنة بخمسين ألفاً، ثم عُدّ نقده وأُقفل يومه */
  async function deliverAndCount(short: number): Promise<void> {
    const number = await w.stored();
    await w.goOut(courier, number);
    await w.accept(courier);
    await w.mustAct(w.cookies.courier, number, "deliver", { collected: 50_000 });
    const { cash, commission } = await myDay();
    expect((await w.closeDay(courier)).statusCode).toBe(200);
    const { id, closedAt } = await w.must<CashClosing>(
      w.cookies.witness,
      "POST",
      `/api/couriers/${courier.id}/cash-counts`,
      { notes: notesOf(cash - commission - short) },
    );
    if (closedAt) return;
    const path = `/api/cash-closings/${id}/answer`;
    await w.must(w.cookies.courier, "POST", path, { answer: "agreed" });
  }

  test("قضية بالمبلغ التقريبي، وتنتقل إلى قضية النقص عندما يُعدّ ناقصاً", async () => {
    const sent = await send(bodyOf("cash", { amount: 40_000, place: "سوق العشار" }));
    expect(await caseOf(sent)).toMatchObject({ kind: "cash_lost", value: 40_000 });
    expect((await caseOf(sent)).events[0]?.note).toContain("سوق العشار");
    await send(bodyOf("cash", { amount: 10_000 }));
    expect(await caseOf(sent)).toMatchObject({ value: 50_000 });
    expect(await waiting()).toEqual([]);

    await deliverAndCount(20_000);
    expect(await caseOf(sent)).toMatchObject({ stage: "closed", outcome: "counted_short" });
    const { rows } = await w.owner.query<{ kind: string }>(
      "select kind from cases where closed_at is null and held_by_id = $1",
      [courier.id],
    );
    expect(rows).toEqual([{ kind: "cash_shortage" }]);
  });

  test("وجد النقد وسلّمه كاملاً: تُغلق وحدها", async () => {
    const sent = await send(bodyOf("cash", { amount: 40_000 }));
    await deliverAndCount(0);
    expect(await caseOf(sent)).toMatchObject({ stage: "closed", outcome: "cash_found" });
  });

  test("المبلغ مطلوب، والشحنة مطلوبة للمفقودة، والموقع رقمان", async () => {
    for (const body of [bodyOf("cash"), bodyOf("lost"), bodyOf("danger", { lat: 30 })]) {
      const { statusCode } = await w.call(
        w.cookies.courier,
        "POST",
        "/api/courier-app/reports",
        body,
      );
      expect(statusCode).toBe(422);
    }
  });
});

test("من يرد: مشرف فرعه ومديره فقط، ولا يرد أحد على بلاغه هو", async () => {
  await send(bodyOf("danger"));
  const [report] = await waiting();
  expect((await answer(report?.id ?? 0, w.cookies.mosulManager)).statusCode).toBe(404);
  expect((await answer(report?.id ?? 0, w.cookies.courier)).statusCode).toBe(403);
  expect((await answer(report?.id ?? 0, w.cookies.store)).statusCode).toBe(403);
  expect(await waiting(w.cookies.mosulManager)).toEqual([]);
});
