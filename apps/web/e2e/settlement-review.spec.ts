import type { SettlementLine, SettlementStatement, Settlements } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { ADMIN, fitsPhone } from "./helpers.ts";

test.use({ storageState: ADMIN.session });

const report: Settlements = {
  items: [
    {
      id: 7,
      name: "فرع النجف",
      regionName: null,
      remitted: 1100,
      funded: 800,
      onTheWay: 800,
      missing: 100,
    },
    {
      id: 8,
      name: "فرع بغداد",
      regionName: null,
      remitted: 300,
      funded: 0,
      onTheWay: 300,
      missing: 0,
    },
    {
      id: 9,
      name: "فرع البصرة",
      regionName: null,
      remitted: 600,
      funded: 0,
      onTheWay: 0,
      missing: 0,
    },
  ],
  total: { remitted: 2000, funded: 800, onTheWay: 1100, missing: 100 },
};

const common = {
  sentAt: "2026-06-01T10:00:00Z",
  receivedAt: "2026-06-01T15:00:00Z",
  senderName: "سالم",
  receiverName: "مصطفى",
};
const waiting: SettlementLine = {
  ...common,
  transferId: 33,
  kind: "fund",
  receivedAt: null,
  receiverName: null,
  branch: { debit: 0, credit: 0 },
  office: { credit: 800, debit: 0 },
  onTheWay: 800,
  missing: 0,
  balance: 300,
};
const statement: SettlementStatement = {
  branchName: "فرع النجف",
  opening: 0,
  closing: 300,
  total: { remitted: 1100, funded: 800, onTheWay: 800, missing: 100 },
  items: [
    {
      ...common,
      transferId: 11,
      kind: "remit",
      branch: { credit: 500, debit: 0 },
      office: { credit: 0, debit: 400 },
      onTheWay: 0,
      missing: 100,
      balance: 500,
    },
    {
      ...common,
      transferId: 22,
      kind: "remit",
      branch: { credit: 600, debit: 0 },
      office: { credit: 0, debit: 700 },
      onTheWay: 0,
      missing: 0,
      balance: 1100,
    },
    waiting,
  ],
};

const reportPath = "**/api/reports/settlements?*";
const detailPath = "**/api/reports/settlements/statement?*";

test("مجاميع الفروع تنتقي ما في الطريق وتفتح النقلة المعنية", async ({ page }) => {
  await page.route(reportPath, (route) => route.fulfill({ json: report }));
  await page.route(detailPath, (route) => route.fulfill({ json: statement }));
  await page.goto("/reports/settlements");
  await page.getByRole("button", { name: /في الطريق/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.locator("tfoot td").nth(1)).toHaveText("1,400");
  await expect(page.locator("tfoot td").nth(3)).toHaveText("1,100");
  const branch = page.locator("tbody tr").filter({ hasText: "فرع النجف" });
  await branch.locator("td").nth(3).getByRole("link").click();
  await expect(page).toHaveURL(/review=sent/);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("رقم 33");
  await expect(page.getByText("متطابق حسابياً", { exact: true })).toHaveCount(2);
  await fitsPhone(page, "settlement-detail");
  await page.getByLabel("اتجاه النقل").selectOption("remit");
  await expect(page.getByText("لا نقل يطابق التصفية.")).toBeVisible();
  await page.getByRole("button", { name: "عرض الكل", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(3);
});

test("النقص والزيادة المتساويان لا يلغي أحدهما الآخر", async ({ page }) => {
  await page.route(detailPath, (route) => route.fulfill({ json: statement }));
  await page.goto("/reports/settlements?branchId=7&review=missing");
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("ناقص 100");
  await page.getByRole("button", { name: /وصل زائداً/ }).click();
  await expect(page.locator("tbody tr")).toHaveCount(1);
  await expect(page.locator("tbody tr")).toContainText("زائد 100");
  await expect(page.getByText(/نقص 0 · زيادة 100/)).toBeVisible();
  const remit = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: /توريد للإدارة/ }) })
    .last();
  await expect(remit.locator("dd")).toHaveText(["1,100", "1,100", "0", "100", "100"]);
});

test("المحجوب لا يصبح صفراً أو مجموعاً جزئياً عند التصفية", async ({ page }) => {
  await page.route(reportPath, (route) =>
    route.fulfill({
      json: {
        ...report,
        items: report.items.map((row) =>
          row.id === 7 ? { ...row, onTheWay: null, funded: null } : row,
        ),
        total: { ...report.total, funded: null, onTheWay: null },
      },
    }),
  );
  await page.route(detailPath, (route) =>
    route.fulfill({
      json: {
        ...statement,
        closing: null,
        total: { ...statement.total, funded: null, onTheWay: null },
        items: statement.items.map((row) =>
          row.kind === "fund"
            ? { ...row, office: null, branch: null, balance: null, onTheWay: null }
            : row,
        ),
      },
    }),
  );
  await page.goto("/reports/settlements?review=sent");
  await expect(page.locator("tfoot td").nth(3)).toHaveText("بعد العدّ");
  await page
    .locator("tbody tr")
    .filter({ hasText: "فرع النجف" })
    .locator("td")
    .nth(3)
    .getByRole("link")
    .click();
  await expect(page.getByText("المطابقة بعد العدّ")).toBeVisible();
  await expect(page.getByText(/في الطريق بعد العدّ/)).toBeVisible();
});
