/** نظام الشركة: نرسل إليه، ونقرأ أخباره، ونترجم حالاته، ونقارن كل ليلة. الشركة هنا سيرفر وهمي */
import {
  addDays,
  type CarrierFile,
  type CarrierStatuses,
  type CarrierWork,
  isoDayOf,
} from "@dahab/shared";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { fakeCompany, giveTo, startCarrier } from "../../../test/carrier.ts";

let b: BranchWork;
let company: Awaited<ReturnType<typeof fakeCompany>>;
let id: number;
beforeAll(async () => {
  b = await createBranchWork();
  company = await fakeCompany();
  id = await startCarrier(b, "api", company.link());
});
afterAll(async () => {
  await b.close();
  await company.close();
});

const run = (name: string) => b.app.background.runNow(name);
const file = () => b.must<CarrierFile>(b.cookies.admin, "GET", `/api/carriers/${id}`);
const statuses = () =>
  b.must<CarrierStatuses>(b.cookies.admin, "GET", `/api/carriers/${id}/statuses`);
const scan = (code: string) =>
  b.must<{ batchId: number }>(b.cookies.store, "POST", `/api/carriers/${id}/scan`, {
    ...{ branchId: b.basra.id, code },
  });
const work = () =>
  b.must<CarrierWork>(b.cookies.store, "GET", `/api/carriers/${id}/work?branchId=${b.basra.id}`);
/** عند الشركة، ووصل رقمها */
async function held(): Promise<string> {
  const number = await b.stored();
  await giveTo(b, id, number);
  await run("carrier_send");
  return number;
}
async function hear(number: string, change: Parameters<typeof company.change>[1], when?: Date) {
  company.change(number, change, true, when);
  await run("carrier_news");
}

async function nightAt(now: string) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(now) });
  await run("carrier_night").finally(() => vi.useRealTimers());
}

describe("الإرسال", () => {
  test("تصل الشركة من القائمة، ويُمسح رقمها عندنا كرقمنا", async () => {
    const number = await b.stored();
    const { batchId } = await scan(number);
    await run("carrier_send");
    const parcel = company.of(number);
    expect(parcel.cod_amount).toBe(50_000);
    expect((await work()).open?.parcels[0]?.theirNumber).toBe(parcel.number);
    const again = await b.call(b.cookies.store, "POST", `/api/carriers/${id}/scan`, {
      ...{ branchId: b.basra.id, code: parcel.number },
    });
    expect(again.json().code).toBe("already_listed");
    // أُخرجت من القائمة، فتُلغى عندها
    await b.must(b.cookies.store, "POST", `/api/carrier-batches/${batchId}/put-back`, { number });
    await run("carrier_send");
    expect(company.of(number).status).toBe("cancelled");
  });

  test("أُخرجت ثم عادت إلى القائمة: شحنة جديدة عندها، وخبرها يصل إلى سطرها الجديد", async () => {
    const number = await b.stored();
    const { batchId } = await scan(number);
    await run("carrier_send");
    const first = company.of(number).number;
    await b.must(b.cookies.store, "POST", `/api/carrier-batches/${batchId}/put-back`, { number });
    await run("carrier_send");
    await giveTo(b, id, number);
    await run("carrier_send");
    expect(company.of(number)).toMatchObject({ reference: `${number}-2`, status: "new" });
    expect(company.of(number).number).not.toBe(first);
    await hear(number, { status: "delivered" });
    expect((await b.get(number)).status).toBe("delivered");
  });

  test("ما ينتظر أكثر من دورة واحدة صغيرة يخرج كله، والمنقطع لا يُجرَّب كله", async () => {
    const numbers = [];
    for (let i = 0; i < 12; i++) numbers.push(await b.stored());
    for (const number of numbers) await scan(number);
    company.state.isDown = true;
    company.state.tried = 0;
    await run("carrier_send");
    expect(company.state.tried).toBeLessThanOrEqual(5);
    company.state.isDown = false;
    await b.owner.query("update carrier_parcels set next_try_at = now() where next_try_at > now()");
    await run("carrier_send");
    for (const number of numbers) expect(company.of(number).status).toBe("new");
    const { open } = await work();
    for (const { number } of open?.parcels ?? []) {
      await b.must(b.cookies.store, "POST", `/api/carrier-batches/${open?.id}/put-back`, {
        number,
      });
    }
    await run("carrier_send");
  });

  test("نظامها متعطل: التسليم يكمل بالورق، وتُرسل عندما يعود", async () => {
    company.state.isDown = true;
    const number = await held();
    expect((await b.get(number)).holderType).toBe("carrier");
    expect((await file()).linkError).toBe("أجاب السيرفر 503");
    company.state.isDown = false;
    await b.owner.query("update carrier_parcels set next_try_at = now() where next_try_at > now()");
    await run("carrier_send");
    expect(company.of(number).reference).toBe(number);
    expect((await file()).linkError).toBeNull();
  });

  test("ما ترفضه لا يُعاد وحده، ويظهر سببه لمن يمسح", async () => {
    company.state.refuses = true;
    const number = await b.stored();
    const { batchId } = await scan(number);
    await run("carrier_send");
    company.state.refuses = false;
    await run("carrier_send");
    const { open } = await work();
    expect(open?.parcels[0]).toMatchObject({ sendError: "المنطقة غير معروفة", theirNumber: null });
    await b.must(b.cookies.store, "POST", `/api/carrier-batches/${batchId}/put-back`, { number });
  });

  test("المفتاح مشفر ولا يعود، وعنوان جديد يحتاج مفتاحاً جديداً", async () => {
    const { secret } = company.link();
    expect(JSON.stringify(await file())).not.toContain(secret);
    const { rows } = await b.owner.query("select secret from carriers where merchant_id = $1", [
      id,
    ]);
    expect(rows[0].secret).not.toContain(secret);
    const moved = await b.call(b.cookies.admin, "PATCH", `/api/carriers/${id}`, {
      baseUrl: "https://other.example.com",
    });
    expect(moved.json().fields.secret).toBeDefined();
    const inside = await b.call(b.cookies.admin, "PATCH", `/api/carriers/${id}`, {
      ...{ baseUrl: "https://10.0.0.5", secret: "another-key-here" },
    });
    expect(inside.json().fields.baseUrl).toBe("العنوان ليس على الإنترنت");
    const log = await b.owner.query(
      "select after::text from audit_log where action like 'carrier.%'",
    );
    expect(JSON.stringify(log.rows)).not.toContain(secret);
  });
});

describe("الأخبار", () => {
  test("تتحول إلى حالاتنا، والتاجر يرى مساراً واحداً", async () => {
    const number = await held();
    await hear(number, { status: "out_for_delivery", failure_reason: "no_answer" });
    expect(await b.get(number)).toMatchObject({ failureReason: "no_answer", attempts: 1 });
    const day = addDays(isoDayOf(new Date()), 3);
    await hear(number, { failure_reason: null, postponed_to: day });
    expect((await b.get(number)).postponedTo).toBe(day);
    await hear(number, { postponed_to: null });
    expect((await b.get(number)).attempts).toBe(2);
    await hear(number, { status: "delivered" });
    expect((await b.get(number)).status).toBe("delivered");
  });

  test("خبر عن شحنة لم نؤكد عددها يعني أنها استلمتها", async () => {
    const number = await b.stored();
    const { batchId } = await scan(number);
    await b.must(b.cookies.store, "POST", `/api/carrier-batches/${batchId}/give`, {
      receiverName: "كرار",
    });
    await run("carrier_send");
    await hear(number, { status: "at_warehouse" });
    expect((await b.get(number)).holderType).toBe("carrier");
  });

  test("قالت استلمتها قبل أن نضغط «خرجت معه»: ينتظر خبرها ثم يُطبق", async () => {
    const number = await b.stored();
    const { batchId } = await scan(number);
    await run("carrier_send");
    await hear(number, { status: "at_warehouse" });
    expect((await b.get(number)).holderType).toBe("branch");
    expect((await file()).refusedUpdates).toBe(0);
    await b.must(b.cookies.store, "POST", `/api/carrier-batches/${batchId}/give`, {
      receiverName: "كرار",
    });
    await run("carrier_news");
    expect((await b.get(number)).holderType).toBe("carrier");
  });

  test("خبر قديم يصل متأخراً لا يمحو الأحدث، والتسليم يُطبق ولو تأخر", async () => {
    const number = await held();
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000);
    const day = addDays(isoDayOf(new Date()), 2);
    await hear(number, { status: "out_for_delivery", postponed_to: day }, at(-1));
    await hear(number, { postponed_to: null, failure_reason: "no_answer" }, at(-9));
    expect(await b.get(number)).toMatchObject({ postponedTo: day, failureReason: null });
    // ساعتها متقدمة يوماً، فلا يصير ما بعده قديماً
    await hear(number, { postponed_to: null, failure_reason: "refused" }, at(1440));
    await hear(number, { failure_reason: null }, at(0.01));
    expect((await b.get(number)).failureReason).toBeNull();
    await hear(number, { status: "delivered" }, at(-5));
    expect((await b.get(number)).status).toBe("delivered");
  });

  test("موعد تأجيل مضى أو بعيد جداً لا يُطبق، ويراه من يتابع", async () => {
    const number = await held();
    for (const day of ["2001-01-01", "9999-12-31"]) {
      await hear(number, { status: "out_for_delivery", postponed_to: day });
      expect((await b.get(number)).postponedTo).toBeNull();
      const [refused] = (await statuses()).refused;
      expect(refused).toMatchObject({ number, problem: expect.stringContaining("موعد التأجيل") });
      await b.must(b.cookies.manager, "POST", `/api/carrier-updates/${refused?.id}/seen`);
    }
  });

  test("نوع حدث لا نعرفه لا يوقف ما بعده", async () => {
    const number = await held();
    company.addEvent("wallet.opened");
    await hear(number, { status: "delivered" });
    expect((await b.get(number)).status).toBe("delivered");
    expect((await file()).linkError).toBeNull();
  });

  test("حالة بلا معنى تنتظر، ومعناها يُحفظ للمرات القادمة", async () => {
    const [first, second] = [await held(), await held()];
    await b.owner.query(
      "update carrier_statuses set meaning = null, reason = null where code = $1",
      ["failed.refused"],
    );
    await hear(first, { status: "out_for_delivery", failure_reason: "refused" });
    expect((await b.get(first)).failureReason).toBeNull();
    const [unknown] = (await statuses()).statuses;
    expect(unknown).toMatchObject({ code: "failed.refused", meaning: null, waiting: 1 });
    expect(await file()).toMatchObject({ unknownCodes: 1, unknownParcels: 1 });
    const saved = await b.must(b.cookies.admin, "PUT", `/api/carriers/${id}/statuses`, {
      statuses: [{ code: "failed.refused", meaning: "failed", reason: "refused" }],
    });
    expect(saved).toEqual({ applied: 1 });
    expect((await b.get(first)).failureReason).toBe("refused");
    await hear(second, { status: "out_for_delivery", failure_reason: "refused" });
    expect((await b.get(second)).failureReason).toBe("refused");
  });

  test("تسليم بعد أن رجعت لا يُطبق، وينبه من يتابع", async () => {
    const number = await held();
    await hear(number, { status: "returned" });
    await hear(number, { status: "delivered" });
    expect((await b.get(number)).status).toBe("out_for_delivery");
    const { refused } = await statuses();
    expect(refused[0]).toMatchObject({ number, code: "delivered" });
    await b.must(b.cookies.manager, "POST", `/api/carrier-updates/${refused[0]?.id}/seen`);
    expect((await file()).refusedUpdates).toBe(0);
  });

  test("قبضت غير مبلغنا: السطر وحده يقف", async () => {
    const number = await held();
    await hear(number, { status: "delivered", cod_amount: 48_000 });
    expect((await file()).disputedLines).toBe(1);
  });
});

describe("ما فاتنا", () => {
  test("بلا خبر منذ يوم: نسأل نظامها عنها", async () => {
    const number = await held();
    company.change(number, { status: "delivered" }, false);
    await run("carrier_ask");
    expect((await b.get(number)).status).toBe("out_for_delivery");
    await b.owner.query(
      "update carrier_parcels set heard_at = now() - interval '25 hours' where status = 'held'",
    );
    await run("carrier_ask");
    expect((await b.get(number)).status).toBe("delivered");
  });

  test("كل ليلة مرة: ما اختلف وحده يُكتب، وما فاتنا يُطبق", async () => {
    const [same, missed, amount] = [await held(), await held(), await held()];
    await hear(same, { status: "at_warehouse" });
    await hear(missed, { status: "at_warehouse" });
    company.change(missed, { status: "delivered" }, false);
    company.change(amount, { cod_amount: 70_000 }, false);
    await nightAt("2099-03-01T00:10:00+03:00");
    expect((await file()).check).toBeNull();
    await nightAt("2099-03-01T03:10:00+03:00");
    const { check } = await file();
    const numbers = check?.differences.map(({ number }) => number) ?? [];
    expect(numbers).toEqual(expect.arrayContaining([missed, amount]));
    expect(numbers).not.toContain(same);
    expect((await b.get(missed)).status).toBe("delivered");

    // فرع آخر يفتح الملف نفسه، ولا يرى شحنات غيره ولا عددها
    const checkFor = async (cookie: string) =>
      (await b.must<CarrierFile>(cookie, "GET", `/api/carriers/${id}`)).check;
    const mine = await checkFor(b.cookies.manager);
    expect(mine?.matched).toBeNull();
    expect(mine?.differences).toEqual(check?.differences);
    const other = await b.addPerson("branch_manager", "branch", { branchId: b.mosul.id });
    expect((await checkFor(await b.signIn(other)))?.differences).toEqual([]);
  });
});
