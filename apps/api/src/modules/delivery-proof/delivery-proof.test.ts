/** إثبات التسليم: متى يُطلب رمز أو صورة، ومن يصدر البديل، وماذا يحدث إذا لم يصل شيء */
import { randomUUID } from "node:crypto";
import {
  type BranchAlert,
  type Case,
  type CaseDetail,
  type CourierAppDay,
  type CourierResultAnswer,
  DELIVERY_CODE,
  type DeliveryProof,
  type NextFollowUp,
  PHOTO_LIMITS,
  type StopProof,
  type SubstituteCode,
} from "@dahab/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantApp } from "../../../test/merchant-app.ts";
import { resetMoney } from "../../../test/money.ts";
import { newPhoto } from "../../../test/photo.ts";
import type { Person } from "../../../test/world.ts";

const CUSTOMER = "07701234567";
const OWNER = "07801111111";
const DEAR = 1_200_000;
const PREPAID = { codAmount: 0, declaredValue: 40_000 };

let w: BranchWork;
let courier: Person;
let received: Map<string, string>;
let helper: string;

beforeAll(async () => {
  w = await createBranchWork();
  courier = w.people.courier;
  received = createMerchantApp(w).received;
  helper = await w.signIn(await w.addPerson("support", "branch", { branchId: w.basra.id }));
});
beforeEach(async () => {
  received.clear();
  await w.owner.query("truncate delivery_codes, shipment_photos, photos, unplaced_results cascade");
  await resetMoney(w);
});
afterAll(() => w.close());

const url = (number: string, path: string) => `/api/courier-app/stops/${number}/code${path}`;
const helps = (number: string, path = "") => `/api/shipments/${number}/proof${path}`;
const codeAt = (phone: string): string => {
  const code = /اكسبرس: (\d{4}) |للمندوب (\d{4})\./.exec(received.get(phone) ?? "");
  if (!code) throw new Error(`no code reached ${phone}`);
  return code[1] ?? code[2] ?? "";
};
const wrongOf = (code: string) => String((Number(code) + 1) % 10_000).padStart(4, "0");

/** في الشارع، ووافق على قائمته */
async function out(over: object): Promise<string> {
  const number = await w.stored(over);
  await w.goOut(courier, number);
  await w.accept(courier);
  return number;
}
const sendCode = (number: string, to = "customer") =>
  w.call(w.cookies.courier, "POST", url(number, ""), { to });
const check = (number: string, code: string) =>
  w.call(w.cookies.courier, "POST", url(number, "/check"), { code });
const withCode = async (number: string) => {
  expect((await sendCode(number)).statusCode).toBe(200);
  return codeAt(CUSTOMER);
};
const substitute = (number: string, cookie = helper) =>
  w.must<SubstituteCode>(cookie, "POST", helps(number, "/substitute"));
const proofAt = async (number: string) =>
  (await w.must<CourierAppDay>(w.cookies.courier, "GET", "/api/courier-app/day")).stops.find(
    (stop) => stop.number === number,
  )?.proof;
const seen = (number: string, cookie = helper) =>
  w.must<DeliveryProof>(cookie, "GET", helps(number));

const record = async (number: string, collected: number, over: object = {}) => {
  const [answer] = await w.must<CourierResultAnswer[]>(
    w.cookies.courier,
    "POST",
    "/api/courier-app/results",
    {
      sentAt: new Date().toISOString(),
      results: [
        {
          ...{ requestId: randomUUID(), number, result: "deliver", collected },
          ...{ at: new Date().toISOString(), knownAt: new Date().toISOString() },
          ...over,
        },
      ],
    },
  );
  return answer;
};
const upload = (number: string, { id = randomUUID(), bytes, cookie = w.cookies.courier }: Upload) =>
  w.app.inject({
    ...{ method: "PUT", cookies: { dahab_session: cookie }, payload: bytes },
    url: `/api/courier-app/photos/${id}?number=${number}&takenAt=${new Date().toISOString()}`,
    headers: { "content-type": "image/jpeg" },
  });
interface Upload {
  id?: string;
  bytes: Buffer;
  cookie?: string;
}

describe("متى يُطلب", () => {
  test("العادية بلا شيء، والمدفوعة وفوق 500,000 رمز أو صورة، وفوق المليون رمز", async () => {
    const plain = await out({});
    const prepaid = await out(PREPAID);
    const high = await out({ codAmount: 300_000, declaredValue: 700_000 });
    const dear = await out({ codAmount: DEAR });
    expect(await proofAt(plain)).toEqual({ need: "none", code: null });
    expect(await proofAt(prepaid)).toEqual({ need: "code_or_photo", code: null });
    expect(await proofAt(high)).toEqual({ need: "code_or_photo", code: null });
    expect(await proofAt(dear)).toEqual({ need: "code", code: null });
  });

  test("تاجر يُدفع له عند التسليم: رمز أو صورة مهما كان المبلغ", async () => {
    const number = await out({});
    await w.owner.query(
      `insert into early_pays (merchant_id, status, ceiling, requested_by, requested_by_name, starts_at)
       select $1, 'active', 1000000, id, full_name, now() from users limit 1`,
      [w.shop],
    );
    expect(await proofAt(number)).toEqual({ need: "code_or_photo", code: null });
    await w.owner.query("delete from early_pays");
    expect(await proofAt(number)).toEqual({ need: "none", code: null });
  });

  test("بلا إثبات: التسليم من هاتفه يصل المشرف، ومن غيره يُرفض", async () => {
    const number = await out(PREPAID);
    expect(await record(number, 0)).toMatchObject({ outcome: "supervisor" });
    const refused = await w.act(w.cookies.courier, number, "deliver");
    expect(refused.json().code).toBe("needs_proof");
    expect((await w.get(number)).status).toBe("out_for_delivery");
  });
});

describe("رمز الزبون", () => {
  test("يصل هاتفه المسجل، ويكتبه المندوب مرة، ثم تُسلَّم ويُكتب كيف ثبتت", async () => {
    const number = await out({ codAmount: DEAR });
    const sent = await sendCode(number);
    expect(sent.json()).toEqual({ tail: "67" });
    expect(received.get(CUSTOMER)).toContain(number);
    const code = codeAt(CUSTOMER);

    expect((await check(number, wrongOf(code))).statusCode).toBe(422);
    const right = await check(number, code);
    expect(right.json()).toEqual<StopProof>({ need: "code", code: "customer" });
    // انقطع الاتصال قبل أن يصله الجواب، فأعادها
    expect((await check(number, code)).statusCode).toBe(200);
    expect(await proofAt(number)).toEqual({ need: "code", code: "customer" });

    expect(await record(number, DEAR)).toMatchObject({ outcome: "saved" });
    const event = (await w.get(number)).events.find(({ type }) => type === "deliver");
    expect(event?.details?.proof).toBe("رمز الزبون");
  });

  test("خمس محاولات خاطئة تنهيه، والأحدث وحده يصلح", async () => {
    const number = await out({ codAmount: DEAR });
    const first = await withCode(number);
    for (let i = 0; i < DELIVERY_CODE.tries; i++) await check(number, wrongOf(first));
    expect((await check(number, first)).json().fields.code).toContain("انتهى");

    const second = await withCode(number);
    const third = await withCode(number);
    if (second !== third) expect((await check(number, second)).statusCode).toBe(422);
    expect((await check(number, third)).statusCode).toBe(200);
  });

  test("للشحنة حد في اليوم، ولا يطلبه من ليست معه، ولا لما يُسلَّم بلا رمز", async () => {
    const number = await out({ codAmount: DEAR });
    for (let i = 0; i < DELIVERY_CODE.perDay.customer; i++) await withCode(number);
    expect((await sendCode(number)).statusCode).toBe(429);
    // يبقى أمامه من لم يصله رمزه: البديل، ثم صاحب المتجر
    for (let i = 0; i < DELIVERY_CODE.perDay.substitute; i++) await substitute(number);
    const over = await w.call(helper, "POST", helps(number, "/substitute"));
    expect(over.json().message).toContain("صاحب المتجر");
    await w.must(helper, "POST", helps(number, "/code"), { to: "owner" });
    const other = await w.call(w.cookies.courier2, "POST", url(number, ""), { to: "customer" });
    expect(other.statusCode).toBeGreaterThanOrEqual(404);
    expect((await sendCode(await out({}))).json().code).toBe("code_not_needed");
  });

  test("رمز زيارة أمس أو مندوب آخر لا يثبت تسليم اليوم", async () => {
    const number = await out({ codAmount: DEAR });
    await check(number, await withCode(number));
    await w.owner.query("update shipments set listed_at = now() + interval '1 second'");
    expect(await proofAt(number)).toEqual({ need: "code", code: null });
  });
});

describe("لم يصل الرمز", () => {
  test("تصل المتابعة أول قائمتها، وتصدر بديلاً يحتاج صورة معه، ويصل تنبيه إلى المدير", async () => {
    const number = await out({ codAmount: DEAR });
    await w.must(w.cookies.courier, "POST", url(number, "/help"));
    const { task } = await w.must<NextFollowUp>(helper, "POST", "/api/follow-ups/next");
    expect(task).toMatchObject({ number, kind: "courier_waiting" });
    expect(await seen(number)).toMatchObject({ need: "code", code: null, mayHelp: true });

    const { code } = await substitute(number);
    expect((await check(number, code)).json()).toEqual({ need: "code", code: "substitute" });
    expect(await record(number, DEAR)).toMatchObject({
      ...{ outcome: "supervisor", message: expect.stringContaining("صورة") },
    });
    const photo = randomUUID();
    expect(await record(number, DEAR, { photos: [photo] })).toMatchObject({ outcome: "saved" });
    expect(await seen(number)).toMatchObject({
      codes: [{ way: "substitute", issuedByName: expect.any(String) }],
      photos: [{ id: null }],
    });

    const alerts = await w.must<BranchAlert[]>(
      w.cookies.manager,
      "GET",
      `/api/branch-alerts?branchId=${w.basra.id}`,
    );
    expect(alerts.find(({ kind }) => kind === "substitute_codes")).toMatchObject({ count: 1 });
  });

  test("لا يصدره المندوب، ولا من لا يعمل في المتابعة", async () => {
    const number = await out({ codAmount: DEAR });
    for (const cookie of [w.cookies.courier, w.cookies.store, w.cookies.mosulManager]) {
      const res = await w.call(cookie, "POST", helps(number, "/substitute"));
      expect(res.statusCode).toBeGreaterThanOrEqual(403);
    }
    expect((await seen(number, w.cookies.store)).mayHelp).toBe(false);
  });

  test("بلا إنترنت يقرؤه للمتابعة، فتكتبه هي ويُقبل تسليمه", async () => {
    const number = await out({ codAmount: DEAR });
    await w.must(helper, "POST", helps(number, "/code"), { to: "customer" });
    await w.must(helper, "POST", helps(number, "/check"), { code: codeAt(CUSTOMER) });
    expect(await record(number, DEAR)).toMatchObject({ outcome: "saved" });
  });

  test("هاتف الزبون مغلق: يوافق صاحب حساب التاجر، بعد أن أُرسل للزبون", async () => {
    const number = await out({ codAmount: DEAR });
    expect((await sendCode(number, "owner")).json().code).toBe("customer_first");
    await withCode(number);
    expect((await sendCode(number, "owner")).statusCode).toBe(200);
    expect((await check(number, codeAt(OWNER))).json()).toEqual({ need: "code", code: "owner" });
    expect(await record(number, DEAR)).toMatchObject({ outcome: "saved" });
  });

  test("لم ينجح شيء: تعود في الإقفال نفسه، بلا محاولة عليها", async () => {
    const number = await out({ codAmount: DEAR });
    const failed = { result: "fail_attempt", reason: "no_code", collected: undefined };
    expect(await record(number, 0, failed)).toMatchObject({ outcome: "saved" });
    expect(await w.get(number)).toMatchObject({ attempts: 0, failureReason: "no_code" });
    const { held } = await w.day(courier);
    expect(held.find((row) => row.number === number)).toMatchObject({ mustReturn: "no_code" });
    // وصل الرمز بعدها فسلّمها: زيارة واحدة
    await check(number, await withCode(number));
    expect(await record(number, DEAR)).toMatchObject({ outcome: "saved" });
    expect((await w.get(number)).attempts).toBe(1);

    const plain = await out({});
    expect(await record(plain, 0, failed)).toMatchObject({ outcome: "again" });
  });
});

describe("صورة التسليم", () => {
  test("النتيجة تسبق ملفها، ويصل بعدها مرة واحدة، ويراه من يرى الشحنة", async () => {
    const number = await out(PREPAID);
    const id = randomUUID();
    expect(await record(number, 0, { photos: [id] })).toMatchObject({ outcome: "saved" });
    const bytes = await newPhoto();
    const [first, again] = [
      await upload(number, { id, bytes }),
      await upload(number, { id, bytes }),
    ];
    expect(first.statusCode).toBe(200);
    expect(again.json().id).toBe(first.json().id);

    const { photos } = await seen(number);
    expect(photos).toMatchObject([{ id: first.json().id }]);
    const open = (cookie: string) =>
      w.call(cookie, "GET", `/api/photos/${photos[0]?.id}?size=small`);
    expect((await open(helper)).statusCode).toBe(200);
    // فرع المصدر يرى الشحنة، والموصل لا يراها
    expect((await open(w.cookies.najafStore)).statusCode).toBe(200);
    expect((await open(w.cookies.mosulManager)).statusCode).toBe(404);
  });

  test("وصولها مرتين في اللحظة نفسها صورة واحدة", async () => {
    const number = await out(PREPAID);
    const sent = { id: randomUUID(), bytes: await newPhoto() };
    const both = await Promise.all([upload(number, sent), upload(number, sent)]);
    expect(both.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
    expect((await seen(number)).photos).toHaveLength(1);
  });

  test("لا تصلح لشحنتين، ولا يرسلها من لم تكن معه", async () => {
    const a = await out(PREPAID);
    const b = await out(PREPAID);
    const bytes = await newPhoto();
    expect((await upload(a, { bytes })).statusCode).toBe(200);
    expect((await upload(b, { bytes })).json().code).toBe("photo_used");
    const other = await upload(a, { bytes: await newPhoto(), cookie: w.cookies.courier2 });
    expect(other.json().code).toBe("not_holder");
    // ورقم لا وجود له جوابه مثله
    const none = await upload("1000000008", {
      ...{ bytes: await newPhoto(), cookie: w.cookies.courier2 },
    });
    expect([none.statusCode, none.body]).toEqual([other.statusCode, other.body]);
  });

  test("ملفها يبقى ستة أشهر بعد انتهاء الشحنة، ثم يُحذف وتبقى بصمته", async () => {
    const number = await out(PREPAID);
    const id = randomUUID();
    await record(number, 0, { photos: [id] });
    await upload(number, { id, bytes: await newPhoto() });
    const passDays = async (days: number) => {
      await w.owner.query("update photos set created_at = created_at - make_interval(days => $1)", [
        days,
      ]);
      await w.owner.query(
        `update shipments set status_changed_at = status_changed_at - make_interval(days => $1)
         where number = $2`,
        [days, number],
      );
      await w.app.background.runNow("old_photos");
    };
    await passDays(PHOTO_LIMITS.shipmentDays - 1);
    expect((await seen(number)).photos).toHaveLength(1);
    await passDays(2);
    expect((await seen(number)).photos).toEqual([]);
  });

  test("لا تكفي وحدها فوق المليون", async () => {
    const number = await out({ codAmount: DEAR });
    expect(await record(number, DEAR, { photos: [randomUUID()] })).toMatchObject({
      outcome: "supervisor",
    });
  });
});

describe("شحنة فيها عيب", () => {
  test("لا تُقبل من هاتفه بلا صورها، وتظهر الصور في قضيتها", async () => {
    const number = await out({});
    const flaw = { result: "fail_attempt", collected: undefined, reason: "wrong_content" };
    const photos = [randomUUID(), randomUUID()];
    expect(await record(number, 0, { ...flaw, photos: [photos[0]] })).toMatchObject({
      outcome: "again",
    });
    expect(await record(number, 0, { ...flaw, photos })).toMatchObject({ outcome: "saved" });
    for (const id of photos) {
      expect((await upload(number, { id, bytes: await newPhoto() })).statusCode).toBe(200);
    }
    const { items } = await w.must<{ items: Case[] }>(helper, "GET", `/api/cases?number=${number}`);
    const { photos: shown } = await w.must<CaseDetail>(helper, "GET", `/api/cases/${items[0]?.id}`);
    expect(shown).toHaveLength(2);
  });
});

describe("مكان التسليم", () => {
  const HOME = { lat: 30.5, lng: 47.8 };
  const NEXT_DOOR = { lat: 30.5005, lng: 47.8 };
  const FAR = { lat: 30.52, lng: 47.8 };
  const due = async (number: string) =>
    (
      await w.owner.query(
        `select is_proven from merchant_dues d join shipments s on s.id = d.shipment_id
         where s.number = $1 and void_at is null`,
        [number],
      )
    ).rows[0].is_proven;
  /** زبون لكل اختبار، فلا يعرفه غيره */
  const customer = () => ({
    recipientPhone: `0771${String(Math.random()).slice(2, 9)}`,
    ...PREPAID,
  });
  const withPlace = async (number: string, place: object, over: object = {}) =>
    expect(await record(number, 0, { ...place, ...over })).toMatchObject({ outcome: "saved" });
  const byCode = async (whose: object, place: object) => {
    const number = await out(whose);
    await w.proveDoor(number);
    await withPlace(number, place);
    return number;
  };

  beforeEach(() => w.owner.query("truncate delivery_places"));

  test("أول تسليم للزبون يثبته رمزه مع الموقع. بلا موقع ينتظر مالها النقد", async () => {
    const known = await byCode(customer(), HOME);
    expect(await due(known)).toBe(true);
    expect((await seen(known)).delivered).toEqual({ place: HOME, meters: null, isFar: false });
    const nowhere = await byCode(customer(), {});
    expect(await due(nowhere)).toBe(false);
    expect((await seen(nowhere)).delivered).toEqual({ place: null, meters: null, isFar: false });
    const day = await w.day(courier);
    expect(day.withoutPlace).toBe(1);
  });

  test("الصورة تكفي عند مكانه المعروف، ولا يُدفع قبل أن يصل ملفها", async () => {
    const whose = customer();
    await byCode(whose, HOME);
    const number = await out(whose);
    const id = randomUUID();
    await withPlace(number, NEXT_DOOR, { photos: [id] });
    expect((await seen(number)).delivered).toMatchObject({ meters: 56, isFar: false });
    expect(await due(number)).toBe(false);
    expect((await upload(number, { id, bytes: await newPhoto() })).statusCode).toBe(200);
    expect(await due(number)).toBe(true);
  });

  test("الصورة وحدها لا تكفي لزبون لا نعرف مكانه، ولا تعرّفنا به", async () => {
    const whose = customer();
    for (let i = 0; i < 2; i++) {
      const number = await out(whose);
      const id = randomUUID();
      await withPlace(number, HOME, { photos: [id] });
      await upload(number, { id, bytes: await newPhoto() });
      expect(await due(number)).toBe(false);
      expect((await seen(number)).delivered?.meters).toBeNull();
    }
  });

  test("بعيد عن مكانه ينتظر النقد ولو كُتب الرمز، ثم يصير هو مكانه المعروف", async () => {
    const whose = customer();
    await byCode(whose, HOME);
    const moved = await byCode(whose, FAR);
    expect(await due(moved)).toBe(false);
    expect((await seen(moved)).delivered).toMatchObject({ isFar: true, meters: 2224 });
    expect(await due(await byCode(whose, FAR))).toBe(true);
  });

  test("تسليم أُلغي لا يعرّفنا بمكان الزبون", async () => {
    const whose = customer();
    const number = await byCode(whose, HOME);
    await w.mustAct(w.cookies.manager, number, "correct_delivery", { note: "لم يستلمها" });
    const next = await byCode(whose, FAR);
    expect((await seen(next)).delivered?.meters).toBeNull();
  });

  test("من اللوحة لا يثبت شيء. والمكان في خط الشحنة لما سُجل من الهاتف", async () => {
    const number = await out(customer());
    await w.proveDoor(number);
    await w.mustAct(w.cookies.courier, number, "deliver");
    expect(await due(number)).toBe(false);
    expect((await seen(number)).delivered).toBeNull();
    const failed = await out(customer());
    await record(failed, 0, {
      ...{ result: "fail_attempt", collected: undefined, reason: "no_answer", ...HOME },
    });
    const event = (await w.get(failed)).events.find(({ type }) => type === "fail_attempt");
    expect(event?.place).toEqual(HOME);
  });
});
