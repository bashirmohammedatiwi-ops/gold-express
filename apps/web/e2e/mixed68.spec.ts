import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
for (const [action, label] of [
  ["confirm_return", "أرجعها إلى التاجر"],
  ["resend", "أعد إرسالها"],
  ["cancel", "ألغها"],
] as const) {
  test(`يتطلب سبباً ويرسل الجاهز فقط في ${action} حتى عند فقد النتيجة`, async ({ page }) => {
    const writes: unknown[] = [];
    let original: { number: string; requestId: string }[] = [];
    await page.route("**/api/shipments/bulk/preview", (r) => {
      original = r.request().postDataJSON().items;
      return r.fulfill({
        json: {
          courier: null,
          items: original.map(({ number }, i) =>
            i
              ? { number, outcome: "refused", message: "تعذر في المعاينة", code: "invalid" }
              : { number, outcome: "changes", message: null, code: null },
          ),
        },
      });
    });
    await page.route("**/api/shipments/bulk", (r) => {
      const data = r.request().postDataJSON();
      writes.push(data);
      return writes.length === 1
        ? r.abort()
        : r.fulfill({
            json: {
              courier: null,
              items: data.items.map(({ number }: { number: string }) => ({
                number,
                outcome: "changes",
                message: null,
                code: null,
              })),
            },
          });
    });
    await page.goto("/shipments");
    await page.getByRole("button", { name: "حدد", exact: true }).click();
    const boxes = page.getByRole("checkbox", { name: /^تحديد [0-9]/ });
    await boxes.first().check();
    await boxes.nth(1).check();
    await page.getByRole("button", { name: "المزيد", exact: true }).last().click();
    await page.getByText(label, { exact: true }).last().click();
    const dialog = page.getByRole("dialog");
    const submit = dialog.getByRole("button", { name: /نفّذ على الجاهز فقط \(1\)/ });
    await expect(submit).toBeDisabled();
    const note = "مراجعة تجريبية";
    await dialog.getByRole("textbox", { name: /السبب/ }).fill(note);
    await submit.click();
    await dialog.getByRole("button", { name: "إعادة إرسال نفس الطلب" }).click();
    await expect(dialog.getByRole("region", { name: "لم تُرسل للتنفيذ" })).toContainText(
      "تعذر في المعاينة",
    );
    expect(writes).toHaveLength(2);
    expect(writes[0]).toMatchObject({ items: original.slice(0, 1), action, note });
    expect(writes[0]).toEqual(writes[1]);
    expect(writes[0]).not.toHaveProperty("reviewed");
  });
}
