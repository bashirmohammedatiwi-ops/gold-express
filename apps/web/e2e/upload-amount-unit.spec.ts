import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
test("تغيير وحدة المبلغ مرتبط بمراجعة الموظف ولا يستأنف بعد تبدل الحساب", async ({ page }) => {
  const file = {
    id: 659,
    merchantId: 11,
    merchantName: "متجر تجريبي",
    name: "المبالغ.csv",
    rows: 1,
    ready: 1,
    readyAmount: 45,
    refused: 0,
    doubtful: 0,
    created: 0,
    missing: [],
    issues: [],
    columns: [{ field: "amount", column: 2 }],
    withoutArea: 0,
    asksThousands: true,
    inThousands: false,
    reviewVersion: "a".repeat(64),
  };
  const sent: { expectedReviewVersion: string; expectedUserId: string }[] = [];
  let reads = 0;
  await page.route("**/api/shipment-uploads/659", (r) => {
    reads++;
    return r.fulfill({ json: file });
  });
  await page.route("**/api/shipment-uploads/659/lines?*", (r) =>
    r.fulfill({ json: { items: [], nextCursor: null } }),
  );
  await page.route("**/api/shipment-uploads/659/columns", (r) => {
    sent.push(r.request().postDataJSON());
    file.reviewVersion = "b".repeat(64);
    return r.fulfill({
      status: 409,
      json: {
        code: sent.length === 1 ? "review_changed" : "work_changed",
        message: "تغيرت البيانات",
      },
    });
  });
  await page.goto("/shipments/files/659");
  const button = page.getByRole("button", { name: /نعم، 45/ });
  await button.click();
  await expect(button).toBeDisabled();
  await page.getByRole("button", { name: "حدّث بيانات الملف" }).click();
  await expect(button).toBeEnabled();
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({
    inThousands: true,
    expectedReviewVersion: "a".repeat(64),
    expectedUserId: expect.any(String),
  });
  const before = reads;
  await button.click();
  await expect(page.getByText(/تغيّرت جلسة العمل/)).toBeVisible();
  await expect(button).toHaveCount(0);
  expect(sent[1]?.expectedReviewVersion).toBe("b".repeat(64));
  expect(reads).toBe(before);
});
