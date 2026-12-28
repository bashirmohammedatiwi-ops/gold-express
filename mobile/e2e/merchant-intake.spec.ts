import { expect } from "@playwright/test";
import { test } from "./fresh.ts";
import { API } from "./office.ts";
import { OWNER, Phone } from "./phone.ts";

/** كما يخرج من نظام لا يعرفنا */
const orderOf = (no: string, city: string) => ({
  event: "new_order",
  order: { no, sum: 45_000, items: [{ title: "قميص قطن" }, { title: "بنطلون جينز" }] },
  customer: { full_name: "مريم حسن", mobile: "07706543210" },
  delivery: { city, address: "حي السعد، قرب الجامع الكبير" },
});

test("نظام لا يعرف واجهتنا: رابط، ثم طلب، ثم مطابقة، ثم شحنة وحدها", async ({
  browser,
  request,
}) => {
  const owner = await Phone.signedIn(browser, OWNER);
  await owner.tap("حسابي");
  await owner.tap(/ربط متجرك/);
  await owner.tap("مفتاح جديد");
  await owner.write("اسمه", "نظام المبيعات");
  await owner.tap("إعدادات أخرى");
  await owner.page.getByRole("switch", { name: /كل المتاجر/ }).click();
  await owner.page.getByRole("checkbox").first().click();
  await owner.tap("أنشئ المفتاح");
  await owner.tap("حفظته");

  await owner.tap(/نظامك لا يعرف واجهتنا/);
  await owner.sees("كيف يعمل؟");
  await owner.shot("intake-start");
  await owner.tap("أنشئ الرابط");
  const link = owner.page.getByText(/\/v1\/in\//).first();
  await expect(link).toBeVisible();
  await owner.shot("intake-link");
  const { pathname } = new URL((await link.textContent()) ?? "");
  const send = async (order: object) =>
    (await request.post(new URL(pathname, API).href, { data: order })).json();
  await owner.tap("حفظته");
  await owner.sees("ننتظر أول طلب");
  await owner.shot("intake-waiting");

  expect(await send(orderOf("1001", "النجف"))).toEqual({
    orders: [{ status: "waiting", number: null }],
  });
  await owner.sees(/هذا طلب من نظامك/);
  await owner.shot("intake-fields");
  await owner.tap(/اختر مكانه/);
  await owner.shot("intake-choose");
  await owner.tap(/order\.sum/);
  await owner.tap("احفظ وأنشئ الشحنات");
  await owner.sees(/أُنشئت في آخر 7 أيام: 1/);

  const { orders } = await send(orderOf("1002", "النجف"));
  expect(orders[0].status).toBe("created");
  await send(orderOf("1003", "قمر"));
  await owner.sees("الطلب 1003");
  await owner.shot("intake-refused");
});
