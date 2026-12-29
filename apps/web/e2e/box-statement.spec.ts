import type { BoxStatement } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const path = "**/api/boxes/*/statement*";
const line = {
  at: "2026-06-01T09:00:00Z",
  paper: null,
  actorName: "سليم",
  note: null,
  otherName: null,
};
const statement: BoxStatement = {
  ownerName: "موظف",
  branchName: "بغداد",
  isOwn: false,
  untilCheck: null,
  opening: 500,
  in: 600,
  out: 250,
  closing: 850,
  count: 2,
  items: [
    { ...line, entryId: 1, kind: "courier_closing", amount: 600, balance: 1100 },
    { ...line, entryId: 2, kind: "delivery_cancelled", amount: -250, balance: 850 },
  ],
};

test("تصفية الحركات تحسب صافي المعروض وتبقي رصيد الفترة كما هو", async ({ page }) => {
  await page.route(path, (route) => route.fulfill({ json: statement }));
  await page.goto("/box/statement");
  await expect(page.getByText("أرصدة الصفحة متطابقة حسابياً")).toBeVisible();
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: /الوارد/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByText(/صافي المعروض/)).toContainText("+600");
  await page.getByRole("button", { name: /الصادر/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByText(/صافي المعروض/)).toContainText("-250");
  await expect(page.getByText("+350", { exact: true })).toBeVisible();
  await expect(page.getByText("850", { exact: true }).first()).toBeVisible();
  const search = page.getByRole("searchbox", { name: /بحث بالاسم/ });
  await search.fill("٦٠٠");
  await expect(page.getByText(/لا توجد حركة مطابقة/)).toBeVisible();
  await search.fill("٢٥٠");
  await expect(rows).toHaveCount(1);
  await page.getByRole("button", { name: "مسح التصفية" }).click();
  await expect(search).toHaveValue("");
  await expect(rows).toHaveCount(2);
});

test("يُنبّه إلى خطأ في رصيد وسيط ولو تطابقت المجاميع", async ({ page }) => {
  await page.route(path, (route) =>
    route.fulfill({
      json: {
        ...statement,
        items: statement.items.map((item) =>
          item.entryId === 1 ? { ...item, balance: 1000 } : item,
        ),
      },
    }),
  );
  await page.goto("/box/statement");
  await expect(page.getByText(/اختلاف في حساب الرصيد/)).toBeVisible();
});

test("لا يعرض أرقاماً قبل جرد الصندوق الشخصي", async ({ page }) => {
  await page.route(path, (route) =>
    route.fulfill({
      json: {
        ...statement,
        isOwn: true,
        count: 0,
        items: [],
        opening: 0,
        closing: 0,
        in: 0,
        out: 0,
      },
    }),
  );
  await page.goto("/box/statement");
  await expect(page.getByText(/بعد أول جرد له/)).toBeVisible();
  await expect(page.getByText("صافي حركة الفترة")).toHaveCount(0);
  await expect(page.getByText(/بقي في الصندوق/)).toHaveCount(0);
});
