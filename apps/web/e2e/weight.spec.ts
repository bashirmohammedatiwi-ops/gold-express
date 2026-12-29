import type { ShipmentList } from "@dahab/shared";
import { test } from "@playwright/test";
import { ADMIN, MANAGER } from "./helpers.ts";
import { weighAll } from "./weight.ts";

/** PAGES=/,/shipments صفحات بعينها، لقياس وقتها مع SLOW */
const ONLY = process.env.PAGES?.split(",");

/** كيلوبايت مضغوطة. من يتجاوزه يحمّل ما لا يحتاجه عند فتحها، كقائمة لا تظهر إلا بضغطة */
const MOST = 400;

for (const { user, session, more } of [
  {
    user: "الإدارة",
    session: ADMIN.session,
    more: ["/branches/7", "/merchants/31", "/tickets/1", "/users/1", "/settings/areas"],
  },
  {
    user: "الفرع",
    session: MANAGER.session,
    more: ["/shipments/new", "/shipments/entry", "/scans/live?branchId=7", "/cases/1"],
  },
]) {
  test(`لا صفحة تحمّل أكثر مما تحتاج: ${user}`, async ({ browser, baseURL }) => {
    test.setTimeout(1_800_000);
    const context = await browser.newContext({
      storageState: session,
      ...(baseURL && { baseURL }),
    });
    const page = await context.newPage();
    await page.goto("/menu");
    const links = page.getByRole("main").getByRole("link");
    await links.first().waitFor();
    const paths = await links.evaluateAll((all) =>
      all.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
    );
    const { items } = (await (await page.request.get("/api/shipments")).json()) as ShipmentList;
    await page.close();
    const [shipment] = items;
    await weighAll(
      () => context.newPage(),
      ONLY ?? [...new Set(["/", ...paths, ...more, `/shipments/${shipment?.number}`])],
      MOST,
    );
    await context.close();
  });
}

test("صفحة الزبون خفيفة", async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const staff = await browser.newContext({
    storageState: ADMIN.session,
    ...(baseURL && { baseURL }),
  });
  const list = await staff.request.get("/api/shipments?status=out_for_delivery");
  const { items } = (await list.json()) as ShipmentList;
  const shipment = await staff.request.get(`/api/shipments/${items[0]?.number}`);
  const { trackingToken } = (await shipment.json()) as { trackingToken: string };
  await staff.close();
  const context = await browser.newContext({ ...(baseURL && { baseURL }) });
  await weighAll(() => context.newPage(), [`/t/${trackingToken}`, "/login"], MOST);
  await context.close();
});
