import { addDays, type OwnGood, type OwnShipment } from "@dahab/shared";
import { afterAll, beforeAll, expect, test } from "vitest";
import { type BranchWork, createBranchWork } from "../../../test/branch-work.ts";
import { createMerchantWork, type MerchantWork } from "../../../test/merchant-work.ts";
import { observeQueries } from "../../../test/queries.ts";

let b: BranchWork;
let m: MerchantWork;
beforeAll(async () => {
  b = await createBranchWork();
  m = await createMerchantWork(b);
});
afterAll(() => b.close());

/** نقيس أعمال الشحنة نفسها، لا استعلامات الدخول والخدمات الخلفية. */
test("إنشاء شحنة عادية بلا استعلامات للصور والبضاعة والتعديلات الفارغة، والإعادة تقرأ الملف الحالي", async () => {
  const body = m.body({ description: "صندوق", codAmount: 3000 });
  const before = await m.logged("own_shipment.created");
  const { value: made, statements: sql } = await observeQueries(() =>
    m.owner.must<OwnShipment>("POST", "shipments", body),
  );
  expect(sql.filter((q) => /insert into "shipments" /i.test(q))).toHaveLength(1);
  // يتضمن ملخص الشحنة نفسه شرط وجود طلب مبلغ، لا نحسبه قراءة مستقلة.
  expect(
    sql.filter(
      (q) =>
        /from "(holidays|parcel_photos|shipment_goods|shipment_changes|amount_requests)"/i.test(
          q,
        ) && !q.includes('from "shipments"'),
    ),
  ).toEqual([]);
  expect(made).toEqual(await m.open(made.number));
  expect(made).toMatchObject({
    need: "below_fee",
    description: "صندوق",
    mayEdit: true,
    goods: [],
    photos: [],
  });
  await b.mustAct(b.cookies.najafStore, made.number, "warehouse_in");
  const again = await m.owner.must<OwnShipment>("POST", "shipments", body);
  expect(again).toEqual(await m.open(made.number));
  expect(again.mayEdit).toBe(false);
  expect(again.steps).toHaveLength(2);
  expect(await m.logged("own_shipment.created")).toBe(before + 1);
});

test("يرى موظف الإدخال عند الإنشاء ما يراه عند الفتح، دون الأجرة أو تنبيه قيمتها", async () => {
  const { device } = await m.hire("order_entry");
  const made = await device.must<OwnShipment>("POST", "shipments", m.body({ codAmount: 3000 }));
  expect(made).toMatchObject({ fee: null, net: null, need: null, mayEdit: true });
  expect(made).toEqual(await m.open(made.number, device));
  expect((await m.stranger.call("GET", `shipments/${made.number}`)).statusCode).toBe(404);
});

test("مهلة التأجيل من فرع المصدر في جواب الإنشاء، وإعادة الطلب تقرأ المهلة الجديدة", async () => {
  const days = (branchId: number | null, postponeDays: number) =>
    b.must(b.cookies.admin, "PUT", "/api/work-rules", {
      branchId,
      rules: { postponeDays },
      daysOff: null,
    });
  await days(null, 4);
  await days(b.basra.id, 5);
  await days(b.najaf.id, 7);
  const body = m.body();
  const first = await m.owner.must<OwnShipment>("POST", "shipments", body);
  expect(first.dates.until).toBe(addDays(first.dates.from, 7));
  expect(first).toEqual(await m.open(first.number));
  await days(b.najaf.id, 2);
  const retry = await m.owner.must<OwnShipment>("POST", "shipments", body);
  expect(retry.number).toBe(first.number);
  expect(retry.dates.until).toBe(addDays(retry.dates.from, 2));
});

test("بنود البضاعة تظهر في الجواب الأول بلا حذف، ولا تتكرر عند إعادة الإرسال", async () => {
  const { id } = await m.owner.must<OwnGood>("POST", "goods", { name: "قميص", price: 9000 });
  const body = m.body({ goods: [{ goodId: id, count: 2 }] });
  const { value, statements } = await observeQueries(() =>
    m.owner.must<OwnShipment>("POST", "shipments", body),
  );
  expect(statements.filter((q) => /delete from "shipment_goods"/i.test(q))).toEqual([]);
  expect(value.goods).toEqual([{ goodId: id, count: 2, name: "قميص" }]);
  expect(await m.open(value.number)).toEqual(value);
  expect(await m.owner.must<OwnShipment>("POST", "shipments", body)).toEqual(value);
});
