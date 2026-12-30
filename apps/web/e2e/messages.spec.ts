/** إعلان التجار بشخصين، ثم رسائل الهاتف: مطفأة أولاً، وتُشغَّل، ويوقفها صاحب الرقم، وتُطفأ */

import { readFileSync } from "node:fs";
import type { Shipment } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import {
  ADMIN,
  createShipment,
  MANAGER,
  openSection,
  shotAll,
  showAllDecisions,
  signedInOnce,
} from "./helpers.ts";
import { MESSAGES_FILE } from "./portal/merchant.ts";

test.use({ storageState: ADMIN.session });

/** موظفة ثانية في الإدارة العامة، راجع apps/api/src/cli/demo/partner-scene.ts */
const SECOND_ADMIN = "07700000016";
const TITLE = "عطلة رأس السنة";

/** ما كانت شركة الرسائل ستوصله إلى هذا الرقم */
const sentTo = (phone: string) =>
  readFileSync(MESSAGES_FILE, "utf8")
    .split("\n")
    .filter((line) => line.startsWith(`[message to ${phone}]`));

const cardOf = (page: Page, title: string) => page.locator("section", { hasText: title });

test("إعلان يكتبه موظف، ويرى كم يصل، ولا يخرج حتى يوافق عليه زميله", async ({
  page,
  playwright,
  browser,
  baseURL,
}) => {
  await page.goto("/");
  await openSection(page, "إدارة التجار");
  await page.getByRole("link", { name: "إعلانات للتجار" }).click();
  await expect(cardOf(page, "الاستلام صباح الخميس").getByText("أُرسل")).toBeVisible();
  await shotAll(page, "announcements");
  await page.getByRole("link", { name: "إعلان جديد" }).click();
  await page.getByLabel("العنوان").fill(TITLE);
  await page
    .getByLabel("النص")
    .fill("لا استلام ولا توصيل يوم الخميس.\nما تسلّمونه مساء الأربعاء يخرج صباح السبت.");
  // الرقم يتبع الاختيار: كل الشركة أكثر من فرع واحد
  const reach = page.getByRole("status").locator(".figure");
  await expect(reach).toBeVisible();
  const everyone = await reach.textContent();
  await page.getByLabel("أين").selectOption({ label: "فرع النجف" });
  await expect(reach).not.toHaveText(everyone ?? "");
  await expect(page.getByText(/رسائل الهاتف مطفأة/)).toBeVisible();
  await shotAll(page, "announcement-new");
  await page.getByLabel("التجار", { exact: true }).selectOption({ label: "أختارهم بأسمائهم" });
  await expect(page.getByRole("button", { name: "أرسله للموافقة" })).toBeDisabled();
  await page.getByLabel("التاجر", { exact: true }).fill("أزياء ليان النجف");
  await page.getByRole("button", { name: "أزياء ليان النجف" }).click();
  await expect(page.getByRole("button", { name: "أزل أزياء ليان النجف" })).toBeVisible();
  await expect(reach).toHaveText("1");
  await page.getByRole("button", { name: "أرسله للموافقة" }).click();

  const mine = cardOf(page, TITLE);
  await expect(mine.getByText("ينتظر الموافقة")).toBeVisible();
  await expect(mine.getByRole("button", { name: "وافق وأرسله" })).toHaveCount(0);
  await expect(mine.getByRole("button", { name: "اسحبه" })).toBeVisible();
  await shotAll(page, "announcement-waiting");

  const storageState = await signedInOnce(playwright, baseURL ?? "", SECOND_ADMIN);
  const context = await browser.newContext({ baseURL: baseURL ?? "", storageState });
  const other = await context.newPage();
  await other.goto("/");
  await showAllDecisions(other);
  await other.getByRole("link", { name: `إعلان للتجار ينتظر موافقتك: ${TITLE}` }).click();
  const theirs = cardOf(other, TITLE);
  await theirs.getByRole("button", { name: "وافق وأرسله" }).click();
  await shotAll(other, "announcement-approve");
  await other.getByRole("dialog").getByRole("button", { name: "أوافق" }).click();
  await expect(theirs.getByText("أُرسل", { exact: true })).toBeVisible();
  await expect(theirs.getByRole("button")).toHaveCount(0);
  await context.close();
});

/** ساعات الإرسال كل اليوم، فلا يتوقف الاختبار على ساعة تشغيله. وثمن يظهر به التقدير */
async function openHours(page: Page) {
  await page.goto("/settings/work-rules");
  for (const [says, value] of [
    [/أول رسالة هاتف في اليوم/, "0"],
    [/وآخر رسالة الساعة/, "24"],
    [/ثمن جزء الرسالة/, "40"],
  ] as const) {
    const row = page.getByRole("button", { name: says });
    await row.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("الرقم الجديد").fill(value);
    await dialog.getByRole("button", { name: "احفظ" }).click();
    await expect(row).toContainText("حُفظ، ويسري من الآن.");
  }
  await shotAll(page, "messages-hours");
}

test("رسائل الهاتف: مطفأة، ثم تعمل، ويوقفها الزبون من صفحته", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.goto("/settings/messages");
  await expect(page.getByText(/رسائل الهاتف مطفأة، فلا تخرج منها واحدة/)).toBeVisible();
  await shotAll(page, "messages-templates-off");
  await openHours(page);
  const branch = await browser.newContext({
    ...{ baseURL: baseURL ?? "", storageState: MANAGER.session },
  });
  const entry = await branch.newPage();

  // الإدارة تختار ما يُرسل وتكتب نصه وهي مطفأة
  await page.goto("/settings/messages");
  await page.getByRole("button", { name: "عدّل رسالة: سجّلها المتجر" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("أرسلها إلى الزبون").check();
  await dialog.getByLabel("النص").fill("ادفع 45000 عند الاستلام");
  await expect(dialog.getByText(/مبلغ/).last()).toBeVisible();
  await dialog.getByLabel("النص").fill("سجّل المتجر طلبك ");
  await dialog.getByRole("button", { name: "رقم الطلب" }).click();
  await dialog.getByLabel("النص").press("End");
  await dialog.getByLabel("النص").pressSequentially(". تابعه: ");
  await dialog.getByRole("button", { name: "رابط المتابعة" }).click();
  await shotAll(page, "messages-template");
  await dialog.getByRole("button", { name: "احفظ الرسالة" }).click();
  await expect(dialog).toHaveCount(0);

  // وهي مطفأة لا يُكتب للزبون شيء
  const phone = "07705551234";
  const baseline = sentTo(phone).length;
  await createShipment(entry);
  await page.goto("/messages");
  await expect(page.getByText("لا رسالة بعد. يبقى السجل هنا شهراً.")).toBeVisible();
  await shotAll(page, "messages-off");

  await page.getByRole("link", { name: "افتح «الأقسام الاختيارية»" }).click();
  const module = cardOf(page, "رسائل الهاتف").first();
  await module.getByRole("button", { name: "شغّله للشركة كلها" }).click();
  await shotAll(page, "messages-turn-on");
  await dialog.getByRole("checkbox").check();
  await dialog.locator('button[type="submit"]').click();
  await expect(module.getByText("يعمل في الشركة كلها")).toBeVisible();

  const number = await createShipment(entry);
  const { trackingToken }: Shipment = await (
    await page.request.get(`/api/shipments/${number}`)
  ).json();
  // قد يظهر 45 في رقم الشحنة أو رمز المتابعة نفسه. نطابق الرسالة كاملة،
  // حتى لا يتسرّب أي مبلغ أو عنوان ولا تُحسب رسالة قديمة لنفس الهاتف.
  const link = new URL(`/t/${trackingToken}`, page.url());
  await expect
    .poll(() => sentTo(phone).slice(baseline), { timeout: 20_000 })
    .toEqual([`[message to ${phone}] سجّل المتجر طلبك ${number}. تابعه: ${link}`]);

  await page.goto("/messages");
  await page.getByRole("searchbox", { name: "هاتف كامل أو رقم شحنة" }).fill(number);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr").getByText("أُرسلت")).toBeVisible();
  await expect(page.getByText(phone)).toHaveCount(0);

  // الزبون يوقفها من الرابط الذي وصله
  const customer = await browser.newContext({
    ...{ viewport: { width: 360, height: 780 }, storageState: { cookies: [], origins: [] } },
  });
  const his = await customer.newPage();
  await his.goto(`/t/${trackingToken}`);
  await shotAll(his, "messages-track");
  await his.getByRole("button", { name: "أوقف الرسائل" }).click();
  await expect(his.getByText("لا نرسل إليك رسائل")).toBeVisible();
  await customer.close();
  const before = sentTo(phone).length;
  const stopped = await createShipment(entry);
  await expect(async () => {
    await page.goto("/messages");
    await page.getByRole("searchbox", { name: "هاتف كامل أو رقم شحنة" }).fill(stopped);
    const row = page.locator("tbody tr").filter({ hasText: stopped });
    await expect(row).toContainText("صاحب الرقم أوقف رسائلنا");
  }).toPass({ timeout: 30_000 });
  expect(sentTo(phone)).toHaveLength(before);
  await page.getByText(/^أرقام أوقفت رسائلنا/).click();
  await shotAll(page, "messages-log");

  // ويتصل فيعيدها الموظف
  await page.getByRole("button", { name: "رقم لا يريد رسائلنا" }).click();
  await dialog.getByLabel("الهاتف").fill("0770 555 1234");
  await expect(dialog.getByText(/أوقفها الزبون/)).toBeVisible();
  await shotAll(page, "messages-stop");
  await dialog.getByRole("button", { name: "أعد رسائلنا إليه" }).click();
  await expect(dialog.getByText("تصله رسائلنا الآن")).toBeVisible();
  await page.keyboard.press("Escape");

  // إعلان بالهاتف: عدد الهواتف وكلفتها قبل أن يُطلب
  await page.goto("/announcements/new");
  await page.getByLabel("العنوان").fill("تأخر الطريق");
  await page.getByLabel("النص").fill("طريق أربيل مقطوع، وتتأخر شحناته يوماً.");
  await page.getByLabel(/وأرسله رسالة إلى هواتف/).check();
  await expect(page.getByText(/هواتف تصلها رسالة: \d+/)).toBeVisible();
  await shotAll(page, "announcement-by-phone");

  await branch.close();
  await page.goto("/settings/modules");
  await module.getByRole("button", { name: "أطفئه في الشركة" }).click();
  await expect(module.getByText("مطفأ في الشركة")).toBeVisible();
});

test("ما لم يُرسل اليوم يُعاد بضغطة", async ({ page }) => {
  // المرسل في الاختبار لا يفشل، فنغيّر جواب السيرفر الحقيقي قبل أن تقرأه الشاشة
  await page.route("**/api/messages/state", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ json: { ...(await response.json()), mayRetry: 1 } });
  });
  await page.route(/\/api\/messages(\?|$)/, async (route) => {
    const response = await route.fetch();
    const { items, nextCursor } = await response.json();
    const [first, ...rest] = items;
    const failed = { ...first, status: "failed", reason: "unsure", mayRetry: true };
    await route.fulfill({ json: { items: [failed, ...rest], nextCursor } });
  });
  const asked: unknown[] = [];
  await page.route("**/api/messages/retry", async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({ json: { count: 1 } });
  });
  await page.goto("/messages");
  await expect(page.getByText("رسائل لم تُرسل اليوم: 1")).toBeVisible();
  await shotAll(page, "messages-failed");
  // انتظار الطلب وحده لا يكفي، فقد يعاد رسم الزر أثناء تحديث السجل.
  const refreshed = page.waitForResponse((response) =>
    response.url().endsWith("/api/messages/state"),
  );
  await page.getByRole("button", { name: "أعد إرسالها", exact: true }).click();
  expect((await refreshed).ok()).toBe(true);
  expect(asked).toEqual([{ id: expect.any(Number) }]);
  await page.getByRole("button", { name: "أعد إرسالها كلها" }).click();
  await expect.poll(() => asked).toContainEqual({ id: null });
  // الشاشة تحدّث نفسها بعد الإعادة، فلو انتهى الاختبار قبل جوابها حُسب خطؤها على الذي بعده
  await page.unrouteAll({ behavior: "ignoreErrors" });
});
