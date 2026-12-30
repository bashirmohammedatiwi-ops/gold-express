/** أرقام العمل: يبحث عن الرقم بكلمة، ويقرأ أثره، ويُسأل قبل ما يمس المال، ويعيده */
import type { WorkRulesView } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { resetRequestCounts } from "../../api/test/e2e-database.ts";
import { ADMIN, MANAGER, shot, shotAll } from "./helpers.ts";

test.beforeAll(resetRequestCounts);

test.describe
  .serial("أرقام العمل", () => {
    test.describe("الإدارة", () => {
      test.use({ storageState: ADMIN.session });

      test("تغيّر رقماً يمس المال بعد سؤال، ثم تعيده إلى أصله", async ({ page }) => {
        await page.goto("/settings/work-rules");
        await shotAll(page, "work-rules");
        await page.getByRole("searchbox", { name: "ابحث عن رقم" }).fill("موافقة واحدة");
        const row = page.getByRole("button", { name: /دفعة التاجر حتى/ });
        await expect(row).toBeVisible();
        await expect(page.getByRole("button", { name: /تُؤجَّل الشحنة/ })).toHaveCount(0);

        await row.click();
        const dialog = page.getByRole("dialog");
        await dialog.getByLabel("الرقم الجديد").fill("1500000");
        await expect(dialog.getByText("دفعة التاجر حتى 1,500,000 د.ع")).toBeVisible();
        await shotAll(page, "work-rules-change");
        await dialog.getByRole("button", { name: "احفظ" }).click();
        // لم يُحفظ بعد: يقرأ من كم إلى كم، ولماذا هو خطر
        await expect(dialog.getByText("بقرار شخص واحد")).toBeVisible();
        await shotAll(page, "work-rules-confirm");
        await dialog.getByRole("button", { name: "نعم، غيّره" }).click();
        await expect(row).toContainText("1,500,000 د.ع");
        await expect(row).toContainText("حُفظ، ويسري من الآن.");
        await expect(row).toContainText("آخر تغيير للشركة كلها");

        await page.getByRole("searchbox", { name: "ابحث عن رقم" }).fill("");
        await page.getByRole("button", { name: /المتغيّرة وحدها/ }).click();
        await expect(row).toContainText("متغيّر");
        await expect(page.getByRole("button", { name: /تُؤجَّل الشحنة/ })).toHaveCount(0);
        await shotAll(page, "work-rules-changed");

        await row.click();
        await page.getByRole("button", { name: /أعده إلى الرقم الأصلي/ }).click();
        // خلف الحوار تختفي الأزرار عن قارئ الشاشة قبل أن يكتمل الحفظ.
        const restored = page.waitForResponse(
          (response) =>
            response.url().endsWith("/api/work-rules") && response.request().method() === "PATCH",
        );
        await dialog.getByRole("button", { name: "نعم، غيّره" }).click();
        const result = await restored;
        expect(result.ok(), await result.text()).toBe(true);
        await expect(dialog).toBeHidden();
        await expect(row).toHaveCount(0);
        const view: WorkRulesView = await (await page.request.get("/api/work-rules")).json();
        expect(view.own.rules.payoutLimit).toBeUndefined();
      });

      test("تفتح من الرقم كل تغييراته في السجل", async ({ page }) => {
        await page.goto("/settings/work-rules?group=merchants");
        await page.getByRole("button", { name: /دفعة التاجر حتى/ }).click();
        await page.getByRole("link", { name: "كل تغييراته" }).click();
        await expect(page).toHaveURL(/settings\/audit/);
        await expect(page.getByText("دفعة تاجر تكفيها موافقة واحدة").first()).toBeVisible();
        await shot(page, "work-rules-log");
      });
    });

    test.describe("مدير الفرع", () => {
      test.use({ storageState: MANAGER.session });

      test("يقرأ أرقام فرعه ولا يجد ما يضغطه", async ({ page }) => {
        await page.goto("/settings/work-rules");
        await expect(page.getByText(/دفعة التاجر حتى/)).toBeVisible();
        await expect(page.getByRole("button", { name: /دفعة التاجر حتى/ })).toHaveCount(0);
        await expect(page.getByRole("button", { name: "حفظ الأيام" })).toHaveCount(0);
        await shotAll(page, "work-rules-reader");
      });
    });
  });
