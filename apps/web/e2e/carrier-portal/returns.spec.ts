import type { CarrierRow, PortalParcel, PortalParcelFile } from "@dahab/shared";
import { expect, type Page, test } from "@playwright/test";
import { fakeCamera, hold } from "../camera.ts";
import { fitsPhone, MANAGER } from "../helpers.ts";
import { COMPANY, own, staffSite, WORKER } from "./company.ts";

const parcels = async (page: Page, view: string) =>
  (await own<{ items: PortalParcel[] }>(page, `/parcels?view=${view}`)).items;

test("الراجع بطرفيه: تعلّم الشركة ما أعادته، ومسحنا وحده يخرجه من عهدتها", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const theirs = await browser.newContext({ storageState: WORKER.session });
  const worker = await theirs.newPage();
  await fakeCamera(worker);
  await worker.goto("/");
  // شحنة ثانية ترجع، فيبقى في القائمة ما لم يُعلَّم
  const [open] = await parcels(worker, "with_you");
  if (!open) throw new Error("demo data has no parcel with the company");
  await worker.goto(`/shipments/${open.number}`);
  await worker.getByRole("button", { name: "غير ذلك" }).click();
  await worker.getByRole("radio", { name: /لن تُسلَّم/ }).check();
  await worker.getByRole("dialog").getByRole("button", { name: "سجّله" }).click();
  await expect(worker.getByRole("dialog")).toHaveCount(0);

  await worker.goto("/");
  await worker.getByRole("link", { name: /ترجع إلينا/ }).click();
  await expect(worker.getByRole("heading", { level: 1, name: "الراجع" })).toBeVisible();
  const code = worker.getByLabel("امسح الملصق أو اكتب الرقم");
  await code.fill("99999999");
  await code.press("Enter");
  await expect(worker.getByText(/ليست في ما ترجعونه/)).toBeVisible();
  // وبكاميرا هاتفهم بدل الماسح
  await worker.getByRole("button", { name: "امسح بالكاميرا" }).click();
  await hold(worker, open.number);
  await expect(worker.getByText("علّمناها")).toBeVisible();
  await expect(worker.getByRole("button", { name: "سجّل أنكم أعدتم شحنة واحدة" })).toBeVisible();
  await fitsPhone(worker, "carrier-returns");
  await worker.getByRole("button", { name: "سجّل أنكم أعدتم شحنة واحدة" }).click();
  await expect(worker.getByText(/تخرج من عهدتكم حين نمسحها/)).toBeVisible();
  await expect(worker.getByText("أعدتموها، وننتظر أن نمسحها")).toBeVisible();
  await expect(worker.getByRole("link", { name: open.number })).toBeVisible();
  await fitsPhone(worker, "carrier-returns-sent");

  // عندنا: المخزن يرى ما قالته، ويمسحه
  const staff = await browser.newContext({
    ...{ storageState: MANAGER.session, baseURL: staffSite(baseURL) },
  });
  const store = await staff.newPage();
  const { items } = await (await store.request.get("/api/carriers")).json();
  const id = (items as CarrierRow[]).find(({ name }) => name === COMPANY)?.id;
  await store.goto(`/carriers/${id}/give?way=returns`);
  const said = store.locator("section", { hasText: "تقول إنها أعادتها" }).last();
  await expect(said.getByText(open.number)).toBeVisible();
  await fitsPhone(store, "carrier-returns-store");
  await store.getByRole("button", { name: "اكتب الرقم" }).click();
  await store.getByLabel("رقم الشحنة").fill(open.number);
  await store.getByRole("button", { name: "سجّلها" }).click();
  await expect(store.getByText(`${open.number} رجعت إلى مخزننا`)).toBeVisible();
  await expect(said.getByText(open.number)).toHaveCount(0);
  await staff.close();

  const now = await own<PortalParcelFile>(worker, `/parcels/${open.number}`);
  expect(now).toMatchObject({ place: "ended", state: "returned" });
  await worker.reload();
  await expect(worker.getByRole("link", { name: open.number })).toHaveCount(0);
  await theirs.close();
});
