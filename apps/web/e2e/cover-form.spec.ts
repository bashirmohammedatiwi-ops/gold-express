import { addDays, COVER_MOST_DAYS, isoDayOf, type Me, type Role } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { ADMIN } from "./helpers.ts";

test.use({ storageState: ADMIN.session });
const person = {
  id: "975cec90-842a-4f22-8cbc-72f9c7557ac7",
  fullName: "موظف التجربة",
  phone: "07700000101",
  role: "operations",
  roleLabel: "عمليات",
  scope: "branch",
  branchId: 21,
  branchName: "الفرع الأول",
  requiresMfa: false,
  isActive: true,
  manageable: true,
};
const base: Role = {
  key: "operations",
  label: "عمليات",
  hint: "عمل المخزن",
  grants: [],
  scopes: ["branch"],
  permissions: ["shipments.store"],
  requiresMfa: false,
  grantable: true,
  holders: 1,
};
const roles: Role[] = [
  base,
  { ...base, key: "accountant", label: "محاسب", permissions: ["cash.receive"], requiresMfa: true },
  { ...base, key: "custom_driver", label: "دور نقل", permissions: ["shipments.carry"] },
  { ...base, key: "central", label: "دور مركزي", scopes: ["company"] },
  { ...base, key: "restricted", label: "غير قابل للمنح", grantable: false },
];

async function open(page: Page, scope: "region" | "branch" | "company", extras = 0) {
  const sent: unknown[] = [];
  const directories: string[] = [];
  await page.route("**/api/auth/me", async (route) => {
    const response = await route.fetch();
    const me: Me = await response.json();
    await route.fulfill({
      response,
      json: {
        ...me,
        user: {
          ...me.user,
          scope,
          branchId: scope === "branch" ? 21 : null,
          branchName: scope === "branch" ? "الفرع الأول" : null,
          regionId: scope === "region" ? 3 : null,
          permissions: [
            "dashboard.use",
            "users.read",
            "users.write",
            ...(scope === "region" ? ["branches.read"] : []),
          ],
        },
      },
    });
  });
  await page.route("**/api/roles", (route) => route.fulfill({ json: roles }));
  await page.route("**/api/users?*", (route) =>
    route.fulfill({ json: { items: [person], nextCursor: null } }),
  );
  await page.route("**/api/branches", (route) => {
    directories.push(route.request().url());
    return route.fulfill({
      json: [
        { id: 21, name: "الفرع الأول", regionId: 3, isActive: true },
        { id: 22, name: "الفرع الثاني", regionId: 3, isActive: true },
        { id: 23, name: "الفرع الثالث", regionId: 4, isActive: true },
        { id: 24, name: "فرع متوقف", regionId: 3, isActive: false },
        ...Array.from({ length: extras }, (_, i) => ({
          id: 100 + i,
          name: `فرع رقم ${i + 1}`,
          regionId: 3,
          isActive: true,
        })),
      ],
    });
  });
  await page.route(/\/api\/covers(\?|$)/, (route) => {
    if (route.request().method() === "POST") {
      sent.push(route.request().postDataJSON());
      return route.fulfill({ json: [] });
    }
    return route.fulfill({ json: { items: [], nextCursor: null } });
  });
  await page.goto("/users/covers");
  await page.getByRole("button", { name: "تغطية جديدة" }).click();
  await page.getByRole("button", { name: /موظف التجربة/ }).click();
  const dialog = page.getByRole("dialog", { name: /تغطية: موظف التجربة/ });
  await expect(dialog).toBeVisible();
  return { dialog, sent, directories };
}

test("تغطية إقليمية تقتصر على الفروع النشطة وتحسب آخر يوم من البداية المختارة", async ({
  page,
}) => {
  const { dialog, sent } = await open(page, "region");
  const role = dialog.getByLabel("بأي دور يعمل هناك");
  await expect(role.locator("option")).toHaveText(["اختر", "عمليات", "محاسب"]);
  await role.selectOption("operations");
  await expect(dialog.getByRole("checkbox", { name: "الفرع الأول" })).toBeDisabled();
  await expect(dialog.getByRole("checkbox")).toHaveCount(2);
  await dialog.getByLabel("الفرع الثاني").check();
  const startsOn = addDays(isoDayOf(new Date()), 25);
  const endsOn = addDays(startsOn, COVER_MOST_DAYS - 1);
  await dialog.getByLabel("من يوم").fill(startsOn);
  const end = dialog.getByLabel("آخر يوم");
  await expect(end).toHaveAttribute("min", startsOn);
  await expect(end).toHaveAttribute("max", endsOn);
  const submit = dialog.getByRole("button", { name: "أعطِ التغطية" });
  await dialog.getByLabel("لماذا").fill("إجازة زميل");
  await end.fill(addDays(endsOn, 1));
  await expect(submit).toBeDisabled();
  await end.fill(endsOn);
  const preview = dialog.getByRole("region", { name: "معاينة التغطية" });
  await expect(preview).toContainText("المدة بالأيام 92");
  await expect(preview).toContainText("الفرع الثاني");
  expect(sent).toEqual([]);
  const dir = process.env.PREVIEW43;
  if (dir) {
    await preview.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/form43.png` });
  }
  await submit.click();
  await expect(dialog).toBeHidden();
  expect(sent).toEqual([
    {
      userId: person.id,
      role: "operations",
      branchIds: [22],
      startsOn,
      endsOn,
      reason: "إجازة زميل",
    },
  ]);
});

test("مسؤول الفرع دون دليل يختار دوراً آخر في فرعه فقط", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 770 });
  const { dialog, directories } = await open(page, "branch");
  await dialog.getByLabel("بأي دور يعمل هناك").selectOption("accountant");
  await expect(dialog.getByRole("checkbox")).toHaveCount(1);
  await expect(dialog.getByLabel("الفرع الأول")).toBeChecked();
  await expect(dialog.getByText(/التحقق بخطوتين إلزامي/)).toBeVisible();
  await dialog.getByLabel("آخر يوم").fill(isoDayOf(new Date()));
  await dialog.getByLabel("لماذا").fill("عمل إضافي");
  await expect(dialog.getByRole("button", { name: "أعطِ التغطية" })).toBeEnabled();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(directories).toEqual([]);
});

test("لا يُستعمل فرع الموظف بديلاً عن دليل غير متاح لمسؤول الشركة", async ({ page }) => {
  const { dialog, directories, sent } = await open(page, "company");
  await expect(dialog.getByText(/اختيار فرع يتطلب/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "أعطِ التغطية" })).toHaveCount(0);
  expect(directories).toEqual([]);
  expect(sent).toEqual([]);
});

test("لا يتجاوز عشرة فروع، ولا يمنح التغطية عند الضغط على إدخال في بحث الفروع", async ({
  page,
}) => {
  const { dialog, sent } = await open(page, "region", 11);
  await dialog.getByLabel("بأي دور يعمل هناك").selectOption("accountant");
  for (let n = 1; n <= 10; n++) {
    await dialog.getByRole("checkbox", { name: `فرع رقم ${n}`, exact: true }).check();
  }
  await expect(dialog.getByRole("checkbox", { name: "فرع رقم 11" })).toBeDisabled();
  await dialog.getByLabel("آخر يوم").fill(isoDayOf(new Date()));
  await dialog.getByLabel("لماذا").fill("تغطية مؤقتة");
  const search = dialog.getByRole("searchbox", { name: "اسم الفرع" });
  await search.fill("رقم ١١");
  await search.press("Enter");
  await expect(dialog.getByRole("checkbox")).toHaveCount(1);
  await expect(dialog.getByRole("region", { name: "معاينة التغطية" })).toContainText("فرع رقم 10");
  await expect(dialog.getByRole("button", { name: "أعطِ التغطية" })).toBeEnabled();
  expect(sent).toEqual([]);
});
