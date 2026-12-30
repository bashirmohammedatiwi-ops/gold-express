import { expect, test } from "@playwright/test";
import { ADMIN, shot } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("الزبون يطلب إخفاء عنوانه، والموظف ينفذه من تذكرته ثم يعيده", async ({ page }) => {
  const { items } = await (await page.request.get("/api/tickets?view=open")).json();
  const ticket = items.find(({ asker }: { asker: string }) => asker === "customer");
  await page.goto(`/tickets/${ticket.id}`);
  const hide = page.getByRole("button", { name: "أخفِ عنوانه عن تاجر جديد عليه" });
  await hide.click();
  await page.getByLabel("لماذا؟ وكيف تأكدت أن الرقم له؟").fill("اتصل من رقمه وذكر شحنته");
  await shot(page, "customer-request");
  await page.getByRole("button", { name: "نفّذ طلبه" }).click();
  await expect(page.getByText("عنوانه مخفي عن تاجر جديد عليه.")).toBeVisible();
  await expect(hide).toBeHidden();
  await shot(page, "customer-privacy");
  await page.getByRole("button", { name: "أظهر عنوانه من جديد" }).click();
  await page.getByLabel("لماذا؟ وكيف تأكدت أن الرقم له؟").fill("غيّر رأيه، ومن رقمه");
  await page.getByRole("button", { name: "نفّذ طلبه" }).click();
  await expect(hide).toBeVisible();
});

test("الإدارة توقف البطاقة عن تاجر وتعيدها، وتغيّر حدودها", async ({ page }) => {
  await page.goto("/merchants/31");
  await page.getByRole("button", { name: "أوقفها عنه" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("لماذا؟").fill("يجمع أرقاماً لا يرسل شحناتها");
  await dialog.getByRole("button", { name: "أوقفها عنه" }).click();
  await expect(page.getByText("متوقفة عنه")).toBeVisible();
  await shot(page, "merchant-card");
  await page.getByRole("button", { name: "أعدها له" }).click();
  await dialog.getByLabel("لماذا؟").fill("أوضح السبب واتفقنا");
  await dialog.getByRole("button", { name: "أعدها له" }).click();
  await expect(page.getByRole("button", { name: "أوقفها عنه" })).toBeVisible();

  await page.goto("/settings/modules");
  await page.getByText("حدود البحث").click();
  const limit = page.getByLabel("عناوين زبائن غيره بلا شحنة في اليوم");
  const path = "/api/customer-card/settings";
  const original = await page.request.get(path);
  expect(original.ok()).toBe(true);
  const settings = await original.json();
  const next = settings.unsavedPerDay === 12 ? "13" : "12";
  await limit.fill(next);
  await shot(page, "card-settings");
  const form = page.locator("form").filter({ has: limit });
  const saved = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === path && response.request().method() === "PUT",
  );
  await form.getByRole("button", { name: "احفظ" }).click();
  expect((await saved).ok()).toBe(true);
  try {
    await page.reload();
    await page.getByText("حدود البحث").click();
    await expect(limit).toHaveValue(next);
  } finally {
    const restored = await page.request.put(path, {
      headers: { origin: new URL(page.url()).origin },
      data: settings,
    });
    expect(restored.ok()).toBe(true);
  }
});
