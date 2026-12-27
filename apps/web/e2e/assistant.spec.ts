import { expect, test } from "@playwright/test";
import { ADMIN, shot } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

test("اقتراح المساعد يملأ الجواب، ويمسحه الموظف إذا لم يناسب", async ({ page }) => {
  const { items } = await (await page.request.get("/api/tickets?view=open&topic=change")).json();
  const ticket = items.find(({ text }: { text: string }) => text.includes("عنوان عملي"));
  await page.goto(`/tickets/${ticket.id}`);
  const reading = page.getByRole("region", { name: "قراءة المساعد" });
  await expect(reading).toContainText("استلام شحنته في مكان عمله");
  const answer = page.getByLabel("الجواب الذي قلته له");
  await expect(answer).toHaveValue(/أقرب نقطة دالة/);
  await shot(page, "assistant-reading");
  await page.getByRole("button", { name: "اقتراح المساعد لا يناسب" }).click();
  await page.getByLabel("ما الخطأ فيه؟").fill("كتب العنوان في مكالمة سابقة");
  await page.getByRole("button", { name: "امسحه" }).click();
  await expect(answer).toHaveValue("");
  await expect(reading).toBeVisible();
});

test("الإدارة تراجع عينة الأسبوع، وتضبط حد المساعد وما لا يجهزه", async ({ page }) => {
  await page.goto("/tickets");
  await page.getByRole("link", { name: "مراجعة المساعد" }).click();
  await expect(page.getByRole("list", { name: "ما قيل" })).toContainText("باجر العصر");
  await shot(page, "assistant-review");
  await page.getByRole("button", { name: "فيه خطأ" }).click();
  await page.getByLabel("ماذا كان يجب أن يفعل؟").fill("يسأله عن الساعة أيضاً");
  await page.getByRole("button", { name: "احفظ" }).click();
  await expect(page.getByText("وفي 1 من 1 خطأ")).toBeVisible();
  await page.getByRole("button", { name: "صحيح" }).click();
  await expect(page.getByText("وفي 1 من 2 خطأ")).toBeVisible();

  await page.goto("/settings/modules");
  const cap = page.getByLabel("أعلى مبلغ في الشهر، بالدولار");
  await cap.fill("4");
  await page.getByText("تغييرات لا يجهزها").click();
  await page.getByLabel("إلغاء الشحنة").check();
  await page.getByRole("button", { name: "احفظ" }).last().click();
  await expect(page.getByText("قارب حد الشهر.")).toBeVisible();
  await shot(page, "assistant-settings");
  await page.reload();
  await expect(cap).toHaveValue("4");
  await cap.fill("400");
  await page.getByRole("button", { name: "احفظ" }).last().click();
  await expect(page.getByText("قارب حد الشهر.")).toBeHidden();
});
