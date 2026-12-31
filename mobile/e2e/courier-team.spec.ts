import type { CourierAppDay } from "@dahab/shared";
import { type Browser, expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { Desk, worksUnder } from "./office.ts";
import { HELPER, MAIN_COURIER, Phone } from "./phone.ts";

const COURIER_APP = "http://localhost:3100/";
/** لا يُسجل شيء في الثانية الأولى من شاشة الزبون */
const settle = (phone: Phone) => phone.page.waitForTimeout(1400);

const dayOf = async (phone: string) =>
  (await Desk.of(phone)).get<CourierAppDay>("/courier-app/day");

const unanswered = async (phone: string) =>
  (await dayOf(phone)).stops.reduce((sum, { changes }) => sum + changes.length, 0);

async function open(browser: Browser, number: string): Promise<Phone> {
  const phone = await Phone.open(browser, number, COURIER_APP);
  await phone.enter();
  return phone;
}

// كل واحد يكمل يوم المندوب نفسه
test.describe.configure({ mode: "serial" });

test("مندوبون يعملون معي: يعطي حياً كاملاً، ويوافق عليه من أخذه من هاتفه", async ({ browser }) => {
  await worksUnder(HELPER, MAIN_COURIER);
  const main = await open(browser, MAIN_COURIER);
  await main.tap("معي شحنتان");
  await main.sees("بقي 2 من 2");
  await settle(main);
  await main.tap("نقدي");
  await main.shot("team-in-cash");
  await main.tap(/^مندوبون يعملون معي/);
  await main.sees("نقدهم كلهم عليك");
  await main.shot("team");
  await main.tap("أعطه");
  await main.tap(/^حي الجامعة/);
  await main.shot("team-give");
  await main.tap("أعطه شحنة واحدة");
  await main.sees(/^صارت مع .+: شحنة واحدة/);
  await main.shot("team-given");
  expect((await dayOf(MAIN_COURIER)).stops.map((stop) => stop.recipientName)).toEqual(["هبة صادق"]);

  const helper = await open(browser, HELPER);
  // معه من قبل تغييران لم يجب عنهما، ولا يوافق قبلهما
  for (const left of [1, 0]) {
    await helper.tap("شاهدته");
    // الزر يعود للتغيير التالي بعد أن تصل القائمة، فلا تقع الضغطة على الأول مرتين
    await expect.poll(() => unanswered(HELPER)).toBe(left);
  }
  await expect(helper.page.getByRole("button", { name: "شاهدته" })).toHaveCount(0);
  await helper.tap(/^معي \d+ شحن/);
  await helper.sees(/^بقي /);
  const [taken] = (await dayOf(HELPER)).stops.filter((stop) => stop.recipientName === "ليث نعمة");
  expect(taken?.state).toBe("to_visit");
  await helper.tap("نقدي");
  // ما قبضه قبل أن يصير تحته للمحاسب، وما بعده لمندوبه الرئيسي
  await helper.sees(/^تسلّم للمحاسب/);
  await helper.tap("حسابي");
  await expect(helper.page.getByRole("button", { name: /مندوبك الرئيسي/ })).toBeVisible();
  await helper.shot("team-helper");
});

test("رفضها ودفع أجرة التوصيل: تدخل نقده مرة واحدة، وتعود الشحنة إلى المخزن", async ({
  browser,
}) => {
  const main = await open(browser, MAIN_COURIER);
  await main.sees("هبة صادق");
  await settle(main);
  const fee = (await dayOf(MAIN_COURIER)).stops[0]?.feeIfRefused ?? 0;
  expect(fee).toBeGreaterThan(0);
  await main.tap("لم تُسلَّم");
  await main.tap("لا يريدها");
  await main.tap("رفض الطلب");
  await main.shot("refused-fee");
  await main.tap(/^دفعها كاملة/);
  const sent = main.page.waitForResponse(/courier-app\/results/, { timeout: 20_000 });
  await main.tap(new RegExp(`^أخذت ${fee.toLocaleString("en-US")}، سجّلها`));
  expect(await (await sent).json()).toMatchObject([{ outcome: "saved" }]);
  await main.sees("انتهى دربك");
  await main.shot("refused-after");
  const { cash, stops } = await dayOf(MAIN_COURIER);
  expect({ cash, state: stops[0]?.state }).toEqual({ cash: fee, state: "returning" });
  expect(stops[0]?.reasonText).toBe("رفض الطلب");
});

test("كشوف التوزيع: كشف اليوم وكيف انتهت شحنتاه، وملفه", async ({ browser }) => {
  const main = await open(browser, MAIN_COURIER);
  await main.tap("نقدي");
  await main.tap("حسابي");
  await main.shot("me");
  await main.tap(/^كشوف التوزيع/);
  await expect(
    main.page.getByRole("button", { name: /معك 1، سُلّمت 0، نُقلت أو فُقدت 1/ }),
  ).toBeVisible();
  await main.shot("manifests");
  await main.tap(/معك 1/);
  await main.sees("ما زالت معك (1)");
  await main.sees(/نُقلت إلى مندوب آخر/);
  await main.shot("manifest");
  await main.tap("تنزيل");
  const file = main.page.waitForEvent("download");
  await main.tap(/^PDF/);
  expect((await file).suggestedFilename()).toMatch(/\.pdf$/);
});
