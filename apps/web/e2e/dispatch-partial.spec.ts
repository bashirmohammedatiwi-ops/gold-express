import { shipmentNumber } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { MANAGER } from "./helpers.ts";

test.use({ storageState: MANAGER.session });
const courierId = "aaea5d45-7064-47f2-8140-4511ec367304";
const courierName = "حسن علي";
const numbers = [shipmentNumber(680), shipmentNumber(681), shipmentNumber(682)];
type Batch = { number: string; requestId: string }[];

for (const width of [1440, 360]) {
  test(`تُرسل الجاهزة فقط وتبقى المتعذرة في المعاينة والتنفيذ للمراجعة ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 960 });
    const previews: Batch[] = [];
    const writes: Batch[] = [];
    await page.route("**/api/dispatch/available?*", (route) =>
      route.fulfill({ json: [{ courierId, courierName, assigned: 2, load: 30 }] }),
    );
    await page.route("**/api/dispatch/pick", (route) =>
      route.fulfill({
        json: {
          number: route.request().postDataJSON().code,
          answer: "picked",
          message: null,
          name: null,
        },
      }),
    );
    for (const preview of [true, false]) {
      await page.route(
        preview ? "**/api/shipments/bulk/preview" : "**/api/shipments/bulk",
        (route) => {
          const batch: Batch = route.request().postDataJSON().items;
          (preview ? previews : writes).push(batch);
          const items = batch.map(({ number }) => {
            if (preview && writes.length === 0 && number === numbers[1])
              return {
                number,
                outcome: "refused",
                code: "already_his",
                message: "موزعة عليه من قبل",
              };
            if (!preview && number === numbers[2])
              return { number, outcome: "refused", code: "moved", message: "انتقلت إلى فرع آخر" };
            return { number, outcome: "changes", code: null, message: null };
          });
          const before = previews.length > 1 ? 3 : 2;
          const after = before + items.filter((item) => item.outcome === "changes").length;
          return route.fulfill({
            json: { items, courier: { courierId, courierName, before, after, load: 30 } },
          });
        },
      );
    }
    await page.goto(`/dispatch/scan?courierId=${courierId}&day=2031-01-01`);
    const scanner = page.getByLabel("الماسح", { exact: true });
    for (const number of numbers) {
      await scanner.fill(number);
      await scanner.press("Enter");
      await expect(page.getByRole("status")).toContainText(number);
    }
    await page.getByRole("button", { name: "أسندها إليه: 3" }).click();
    const dialog = page.getByRole("dialog");
    const execute = dialog.getByRole("button", { name: /^نفّذ على/ });
    await expect(dialog.getByText(/سيُرسل الجاهز فقط/)).toBeVisible();
    await expect(dialog.getByText(/موزعة عليه من قبل/)).toBeVisible();
    expect(writes).toHaveLength(0);
    const initial = previews[0] ?? [];
    expect(initial.map((row) => row.number)).toEqual(numbers);
    await execute.click();
    const omitted = dialog.getByRole("region", { name: "لم تُرسل للتنفيذ" });
    await expect(omitted).toContainText("موزعة عليه من قبل");
    await expect(omitted).toContainText(shipmentNumber(681));
    await expect(omitted).not.toContainText("انتقلت إلى فرع آخر");
    await expect(dialog.getByText(/انتقلت إلى فرع آخر/)).toBeVisible();
    await expect(dialog.getByText(/أُرسلت ولم تتغيّر/)).toBeVisible();
    expect(writes).toEqual([[initial[0], initial[2]]]);
    const retry = dialog.getByRole("button", { name: /^أعد المحاولة على الباقي: 2/ });
    await expect(retry).toBeVisible();
    expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    if (process.env.PREVIEW68) {
      await page.screenshot({
        path: `${process.env.PREVIEW68}/${width === 360 ? "phone" : "desktop"}68.png`,
      });
    }
    await retry.click();
    await expect(execute).toBeVisible();
    expect(previews.at(-1)).toEqual(initial.slice(1));
    expect(writes).toHaveLength(1);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "القائمة 2" }).click();
    await expect(dialog).toContainText(shipmentNumber(681));
    await expect(dialog).toContainText(shipmentNumber(682));
    await expect(dialog).not.toContainText(shipmentNumber(680));
    expect(writes).toHaveLength(1);
  });
}
