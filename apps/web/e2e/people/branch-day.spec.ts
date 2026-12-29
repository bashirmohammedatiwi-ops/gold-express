/**
 * يوم كامل في فرع جديد، من أول شحنة حتى يُغلق دفتره: كل واحد يبدأ من حيث انتهى الذي قبله.
 * المشرف، ثم المخزن، ثم المندوب من تطبيقه، ثم رجوعه، ثم المحاسب، ثم مدير الفرع. راجع docs/people.md
 */
import { type CourierAppDay, type CourierResultAnswer, notesOf } from "@dahab/shared";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { openSection, shotAll } from "../helpers.ts";
import { NAMES, type NewBranch, openBranch, type Worker } from "./new-branch.ts";

test.describe.configure({ mode: "serial", timeout: 120_000 });

let branch: NewBranch;
test.beforeAll(async ({ playwright, baseURL }) => {
  branch = await openBranch(playwright, baseURL ?? "");
});

/** يفتح النظام بحسابه، ويقف حيث يضعه عمله */
async function arrive(browser: Browser, worker: Worker): Promise<Page> {
  const context = await browser.newContext({ storageState: branch.sessions[worker] });
  const page = await context.newPage();
  await page.goto("/");
  return page;
}

/** جهاز المسح يكتب الرقم كله في لحظة ثم Enter. من الصفحة نفسها، فجهاز اختبار بطيء لا يُظن يداً تكتب */
async function scanAll(page: Page, codes: readonly string[], back: RegExp): Promise<void> {
  await expect(page.getByText("امسح أول شحنة")).toBeVisible();
  for (const code of codes) {
    await page.getByRole("textbox", { name: "الماسح" }).evaluate((element, text) => {
      const input = element as HTMLInputElement;
      for (const digit of text) {
        input.value += digit;
        input.dispatchEvent(new InputEvent("input", { bubbles: true }));
      }
      input.form?.requestSubmit();
    }, code);
    await expect(page.getByRole("status")).toContainText(code);
  }
  await page.getByRole("button", { name: "إنهاء" }).click();
  await page.waitForURL(back);
}

async function writeNotes(page: Page, amount: number): Promise<void> {
  for (const [note, count] of Object.entries(notesOf(amount))) {
    const name = `عدد فئة ${Number(note).toLocaleString("en")}`;
    await page.getByLabel(name, { exact: true }).fill(String(count));
  }
}

test("المخزن: يفتح على قائمة عمله، ويُدخل ما جلبه التاجر بالمسح", async ({ browser }) => {
  const page = await arrive(browser, "operations");
  await page.waitForURL(/\/store$/);
  await page.getByRole("button", { name: /أدخل ما وصل من التجار/ }).click();
  await scanAll(page, branch.parcels, /\/store$/);
  await shotAll(page, "people-store");
});

test("المشرف: يختار من يأخذ المنطقة، ثم يوزع شحنات اليوم بضغطة", async ({ browser }) => {
  const page = await arrive(browser, "supervisor");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(branch.name);
  await openSection(page, "التوزيع");
  await page.getByRole("link", { name: "من يأخذ المناطق" }).click();
  await page.getByRole("button", { name: `رتّب ${branch.area}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("أضف مندوباً").selectOption({ label: NAMES.courier });
  await dialog.getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByRole("button", { name: /^بلا مندوب 0/ })).toBeVisible();

  await openSection(page, "التوزيع");
  await page
    .getByLabel("يوم التوزيع")
    .fill(new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Baghdad" }));
  await page.getByRole("button", { name: "وزّعها على من يعرف مناطقها" }).click();
  await expect(page.getByRole("button", { name: /^غيّر توزيع/ }).first()).toBeVisible();
  await shotAll(page, "people-dispatch");
});

test("المخزن: يخرّج المندوب بالمسح، ولا يخرج معه إلا ما مُسح", async ({ browser }) => {
  const page = await arrive(browser, "operations");
  await page.getByRole("button", { name: `خرّج ${NAMES.courier}` }).click();
  await scanAll(page, branch.parcels, /\/store$/);
});

test("المندوب من تطبيقه: يوافق على قائمته، ويسلّم اثنتين، ويرفض الزبون الثالثة", async ({
  playwright,
  baseURL,
}) => {
  const app = await playwright.request.newContext({
    ...(baseURL && { baseURL, extraHTTPHeaders: { origin: baseURL } }),
    storageState: branch.sessions.courier,
  });
  const today = async (): Promise<CourierAppDay> => (await app.get("/api/courier-app/day")).json();
  expect((await today()).offer).toEqual({ fresh: 3, kept: 0, amount: 100_000 });
  const accepted = await app.post(`/api/couriers/${branch.courierId}/day/accept`, {
    data: { count: 3, amount: 100_000 },
  });
  expect(accepted.ok(), await accepted.text()).toBe(true);
  const [first, second, third] = branch.parcels;
  const at = new Date().toISOString();
  const said = (number: string, more: object) => ({
    ...{ requestId: crypto.randomUUID(), number, at, knownAt: at },
    ...more,
  });
  const sent = await app.post("/api/courier-app/results", {
    data: {
      sentAt: at,
      results: [
        said(first, { result: "deliver", collected: 45_000 }),
        said(second, { result: "deliver", collected: 30_000 }),
        said(third, { result: "fail_attempt", reason: "refused" }),
      ],
    },
  });
  const answers: CourierResultAnswer[] = await sent.json();
  expect(answers.map(({ outcome }) => outcome)).toEqual(["saved", "saved", "saved"]);
  expect(await today()).toMatchObject({ delivered: 2, cash: 75_000, commission: 4000 });
});

test("المشرف: يمسح ما بقي مع المندوب أمامه، وينتهي يومه", async ({ browser }) => {
  const page = await arrive(browser, "supervisor");
  await openSection(page, "رجوع المندوبين");
  await expect(page.getByRole("heading", { level: 2, name: NAMES.courier })).toBeVisible();
  await page.getByRole("button", { name: "امسح ما يبقى معه: 1" }).click();
  await scanAll(page, [branch.parcels[2]], /\/closing/);
  await page.getByRole("button", { name: "أؤكد: 1 أمامي" }).click();
  await expect(page.getByText("انتهى يوم كل المندوبين.")).toBeVisible();
});

test("المحاسب: يعدّ نقد المندوب قبل أن يرى المطلوب، ثم يجهّز دفعة التاجر", async ({ browser }) => {
  const page = await arrive(browser, "accountant");
  await page.waitForURL(/\/cash/);
  await expect(page.getByRole("heading", { level: 2, name: NAMES.courier })).toBeVisible();
  await expect(page.getByText("المطلوب منه")).toHaveCount(0);
  // 75,000 قبضها، وعمولته 4,000 يأخذها منها
  await writeNotes(page, 71_000);
  await page.getByRole("button", { name: "ثبّت العدّ" }).click();
  await expect(page.getByText("مطابق").first()).toBeVisible();
  await expect(page.getByText(`عدّه ${NAMES.accountant}`)).toBeVisible();

  await openSection(page, "دفع التجار");
  await page.getByRole("button", { name: "دفعة جديدة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /مكتبة الجسر/ }).click();
  await dialog.getByLabel("المبلغ").fill("65000");
  await dialog.getByRole("button", { name: "جهّز الدفعة" }).click();
  await page.waitForURL(/id=\d+/);
});

test("مدير الفرع: يوافق على الدفعة، ويسلّمها المحاسب ويجرد صندوقه، ثم ينتهي يوم الفرع", async ({
  browser,
}) => {
  const manager = await arrive(browser, "manager");
  await expect(manager.getByRole("heading", { level: 1 })).toContainText(branch.name);
  const waiting = manager.getByRole("listitem").filter({ hasText: "دفعات تجار تنتظر الموافقة" });
  await waiting.getByRole("link").click();
  await manager.getByRole("button", { name: /^وافق على دفع/ }).click();
  await expect(manager.getByRole("button", { name: /^وافق على دفع/ })).toHaveCount(0);

  const accountant = await arrive(browser, "accountant");
  await openSection(accountant, "دفع التجار");
  await accountant.getByRole("button", { name: /مكتبة الجسر/ }).click();
  await accountant.getByRole("button", { name: /^سلّمت/ }).click();
  const paid = accountant.getByRole("dialog");
  await paid.getByLabel("من استلم المبلغ؟").fill("صاحب المكتبة");
  await paid.getByRole("button", { name: "سلّمتها" }).click();
  await expect(paid).toHaveCount(0);

  await openSection(accountant, "التوريد");
  await accountant.getByRole("link", { name: "جرد الصندوق" }).first().click();
  await accountant.getByRole("button", { name: "اجرد صندوقي" }).click();
  await writeNotes(accountant, 6000);
  await accountant.getByRole("button", { name: "ثبّت العدّ" }).click();
  await expect(accountant.getByText(/^آخر جرد،/)).toBeVisible();

  await openSection(manager, "المال");
  await manager.getByRole("link", { name: "إنهاء يوم الفرع" }).first().click();
  await expect(manager.getByText("كل شيء جاهز لإنهاء اليوم")).toBeVisible();
  await manager.getByRole("button", { name: /^أنهِ يوم/ }).click();
  await expect(manager.getByText(/^انتهى يوم/)).toBeVisible();
  await shotAll(manager, "people-day-ended");
});
