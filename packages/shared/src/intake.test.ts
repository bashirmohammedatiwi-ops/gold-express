import { expect, test } from "vitest";
import { flatOrder, guessPaths, INTAKE_LIMITS, readOrder, valueAt } from "./intake.ts";

const ORDER = {
  event: "order.created",
  store: { name: "متجر الواحة" },
  order: {
    id: 9917,
    number: "1001",
    customer: { name: "مريم حسن", phone: 7701234567, email: null },
    shipping: { city: "البصرة", address_1: "العشار، قرب الجامع" },
    items: [
      { name: "قميص", qty: 1 },
      { name: "بنطلون", qty: 2 },
    ],
    total: "45,000",
  },
};

test("الطلب يصير حقولاً بمساراتها، وما في القائمة معاً", () => {
  const order = flatOrder(ORDER);
  expect(order["order.customer.phone"]).toBe("7701234567");
  expect(order["order.items[].name"]).toBe("قميص، بنطلون");
  expect(order).not.toHaveProperty("order.customer.email");
});

test("نعرف الشائع من الأسماء، ويُقرأ الطلب به", () => {
  const order = flatOrder(ORDER);
  const paths = guessPaths(Object.keys(order));
  expect(paths).toEqual({
    ...{ name: "order.customer.name", phone: "order.customer.phone" },
    ...{ province: "order.shipping.city", address: "order.shipping.address_1" },
    ...{ amount: "order.total", reference: "order.number", description: "order.items[].name" },
  });
  expect(readOrder(order, paths, false).shipment).toMatchObject({
    ...{ recipientPhone: "07701234567", codAmount: 45_000, governorate: "basra" },
    ...{ reference: "1001", description: "قميص، بنطلون" },
  });
});

test("طلب بلا رقم لا يُنشأ، فقد يصل مرتين", () => {
  const order = flatOrder({ phone: "07701234567", address: "البصرة، العشار", total: 5000 });
  const paths = { phone: "phone", address: "address", amount: "total", reference: "id" };
  expect(readOrder(order, paths, false).problem).toBe("رقم الطلب فارغ");
});

test("محرف ناقص أو مقصوص لا يصل القاعدة، واسم من أسماء اللغة ليس حقلاً", () => {
  const order = flatOrder({ "na\ud800me": "مر\ud800يم\0", note: `${"x".repeat(499)}😀` });
  for (const text of Object.entries(order).flat()) {
    expect(text.isWellFormed()).toBe(true);
    expect(text).not.toContain("\0");
  }
  for (const path of ["constructor", "toString", "__proto__"]) {
    expect(valueAt(order, path)).toBeUndefined();
    expect(readOrder(order, { reference: path }, false).problem).toBe("رقم الطلب فارغ");
  }
});

test("طلب مُعدّ للإثقال يبقى صغيراً", () => {
  let deep: object = { x: 1 };
  for (let i = 0; i < 1000; i++) deep = { x: deep };
  expect(flatOrder(deep)).toEqual({});
  const wide = Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`k${i}`, "x"]));
  expect(Object.keys(flatOrder(wide))).toHaveLength(INTAKE_LIMITS.paths);
  expect(flatOrder("نص")).toEqual({ "": "نص" });
});
