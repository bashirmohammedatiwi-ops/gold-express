import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session, viewport: { width: 360, height: 780 } });

for (const printOnly of [true, false]) {
  test(
    printOnly
      ? "للكاتب الطباعة والعدد والإلغاء في صف واحد على الهاتف"
      : "أوامر المدير ظاهرة في صفين على الهاتف",
    async ({ page }) => {
      if (printOnly)
        await page.route("**/api/auth/me", async (route) => {
          const response = await route.fetch();
          const me = await response.json();
          me.user.permissions = ["dashboard.use", "shipments.read", "shipments.write"];
          await route.fulfill({ response, json: me });
        });
      await page.goto("/shipments");
      await page
        .getByRole("button", { name: printOnly ? "حدد للطباعة" : "حدد", exact: true })
        .click();
      await page
        .getByRole("checkbox", { name: /^تحديد / })
        .first()
        .check();
      const bar = page.getByRole("group", { name: "إجراءات الشحنات المحددة" });
      const close = bar.getByRole("button", { name: "ألغِ تحديدها كلها" });
      const link = bar.getByRole("link", { name: "الملصقات" });
      await expect(link).toBeInViewport({ ratio: 1 });
      const size = bar.getByRole("combobox", { name: "مقاس الملصق بالسنتيمتر" });
      await expect(size).toBeInViewport({ ratio: 1 });
      await size.selectOption("square");
      await expect(link).toHaveAttribute("href", /&paper=square$/);
      await expect(close).toBeInViewport({ ratio: 1 });
      const assign = bar.getByRole("button", { name: "أسندها إلى مندوب" });
      const more = bar.getByRole("button", { name: "المزيد" });
      if (printOnly) {
        await expect(assign).toHaveCount(0);
        await expect(more).toHaveCount(0);
      } else {
        await expect(assign).toBeInViewport({ ratio: 1 });
        await expect(more).toBeInViewport({ ratio: 1 });
      }
      await page.evaluate(() => document.fonts.ready.then(() => true));
      expect(await bar.evaluate((el) => el.getBoundingClientRect().height)).toBeLessThanOrEqual(
        printOnly ? 52 : 104,
      );
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        360,
      );
      if (process.env.PREVIEW57)
        await page.screenshot({
          path: `${process.env.PREVIEW57}/${printOnly ? "print" : "manager"}57.png`,
        });
      if (!printOnly) {
        await more.click();
        await expect(page.getByRole("menuitem").first()).toBeVisible();
        await page.keyboard.press("Escape");
      }
      await close.click();
      await expect(bar).toHaveCount(0);
    },
  );
}

test("لا يستعلم عن مندوبي فرع خارج المنطقة ويزيل المندوب عند تبديل الفرع", async ({ page }) => {
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me = await response.json();
    Object.assign(me.user, {
      scope: "region",
      branchId: null,
      regionId: 3,
      permissions: ["dashboard.use", "shipments.read", "branches.read"],
    });
    await route.fulfill({ response, json: me });
  });
  const branches = [
    { id: 7, name: "الأول", regionId: 3 },
    { id: 8, name: "الثاني", regionId: 3 },
    { id: 9, name: "الثالث", regionId: 4 },
  ];
  await page.route("**/api/branches", (r) => r.fulfill({ json: branches }));
  await page.route("**/api/branch-names", (r) => r.fulfill({ json: branches }));
  const courierId = "aaea5d45-7064-47f2-8140-4511ec367304";
  const asked: string[] = [];
  await page.route("**/api/branches/*/couriers", (r) => {
    const branch = new URL(r.request().url()).pathname.split("/").at(-2) ?? "";
    asked.push(branch);
    return r.fulfill({ json: branch === "7" ? [{ id: courierId, fullName: "علي" }] : [] });
  });
  await page.goto("/shipments?atBranchId=9");
  await page.getByRole("button", { name: "أضف شرطاً" }).click();
  const dialog = page.getByRole("dialog");
  const location = dialog.getByLabel("موجودة الآن في فرع");
  await expect(location.locator("option[value='9']")).toBeDisabled();
  expect(asked).toEqual([]);
  await location.selectOption("7");
  const courier = dialog.getByLabel("بعهدة المندوب");
  await courier.selectOption(courierId);
  await expect(page).toHaveURL(/courierId=/);
  await location.selectOption("8");
  await expect(courier).toHaveValue("");
  await expect(page).toHaveURL(/atBranchId=8/);
  await expect(page).not.toHaveURL(/courierId=/);
  expect(asked).toEqual(["7", "8"]);
});
