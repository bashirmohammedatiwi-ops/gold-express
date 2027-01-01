import type { OwnTicket } from "@dahab/shared";
import { expect, test } from "@playwright/test";
import { OWNER, own, ownMake } from "./merchant.ts";

test.use({ storageState: OWNER.session });

test("ضاع جواب رده وكُتب بعده سطر آخر: يعيد الإرسال فلا يُكتب مرتين", async ({ page }) => {
  await page.goto("/help");
  await page.getByRole("button", { name: "اكتب لنا" }).click();
  const asking = page.getByRole("dialog");
  await asking.getByRole("radio").first().check();
  await asking.getByLabel("اكتب ما تريد").fill("متى يأتي المندوب إلى المتجر؟");
  await asking.getByRole("button", { name: "أرسل" }).click();
  await page.waitForURL(/\/help\/\d+$/);
  const path = `/tickets/${page.url().split("/").at(-1)}`;

  // وصل كلامه، والجواب ضاع في الطريق
  await page.route(
    `**${path}/steps`,
    async (route) => {
      await ownMake(page, `${path}/steps`, route.request().postDataJSON());
      await route.abort();
    },
    { times: 1 },
  );
  const words = "نحتاجه قبل الظهر";
  await page.getByLabel("ردك").fill(words);
  await page.getByRole("button", { name: "أرسل", exact: true }).click();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await ownMake(page, `${path}/steps`, {
    ...{ step: "answer", note: "والمتجر مفتوح حتى الثامنة", photoIds: [] },
  });
  await page.getByRole("button", { name: "أرسل", exact: true }).click();
  await expect(page.getByLabel("ردك")).toHaveValue("");
  const { lines } = await own<OwnTicket>(page, path);
  expect(lines.filter(({ note }) => note === words)).toHaveLength(1);

  // وما يقوله ثانية وهو يراه يُكتب
  await page.getByLabel("ردك").fill(words);
  await page.getByRole("button", { name: "أرسل", exact: true }).click();
  await expect(page.getByText(words)).toHaveCount(2);
});
