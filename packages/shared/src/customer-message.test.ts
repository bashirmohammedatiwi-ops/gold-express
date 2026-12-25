import { describe, expect, test } from "vitest";
import { readCustomerMessage } from "./index.ts";

const AREAS = [
  { id: 1, governorate: "baghdad", name: "المنصور" },
  { id: 2, governorate: "basra", name: "الزبير" },
  { id: 3, governorate: "karbala", name: "حي الحسين" },
  { id: 4, governorate: "basra", name: "حي الحسين" },
  { id: 5, governorate: "baghdad", name: "الكرادة" },
  { id: 6, governorate: "najaf", name: "حي السلام" },
] as const;
const read = (message: string) => readCustomerMessage(message, AREAS);

describe("رسالة الزبون", () => {
  test("رسالة مرتبة تملأ كل الحقول", () => {
    expect(
      read("السلام عليكم\nمريم حسن\n0770 555 0121\nالبصرة، الزبير، قرب جامع النور\n45 ألف"),
    ).toEqual({
      name: "مريم حسن",
      phone: "07705550121",
      phone2: null,
      governorate: "basra",
      areaId: 2,
      landmark: "قرب جامع النور",
      codAmount: 45_000,
    });
  });

  test.each([
    ["نور 0٧٨٠٥٥٥٠١١١ المنصور", "07805550111", null],
    ["+964 780 555 0111", "07805550111", null],
    ["07705550121 07801112222", "07705550121", "07801112222"],
    ["07705550121 وأيضاً 07705550121", "07705550121", null],
    ["0770555012", null, null],
  ])("الهاتف في: %s", (message, phone, phone2) => {
    expect(read(message)).toMatchObject({ phone, phone2 });
  });

  test.each([
    ["٣٥٫٥ الف", 35_500],
    ["٤٥٠٠٠", 45_000],
    ["45.000 دينار", 45_000],
    ["5 الاف", 5_000],
    ["45 آلاف", 45_000],
    ["2026/12/25 السعر 32,000", 32_000],
    ["المنصور شارع 14 رمضان 32,000", 32_000],
    ["07705550121 07801112222 45 الف", 45_000],
    ["محلة 8420 زقاق 5 المبلغ 45 الف", 45_000],
  ])("مبلغ واضح: %s", (message, codAmount) => {
    expect(read(message).codAmount).toBe(codAmount);
  });

  test.each([
    "علي 07705550121 1,250,000",
    "مليون و250 الف",
    "45 الف او 50 الف",
    "45 او 50 الف",
    "40-45 الف",
    "40 والتوصيل 5 الف",
    "40 الف و5 الاف توصيل",
    "محلة 8420 زقاق 5، السعر 45",
    "45100",
    "45.000 الف",
    "45 الف خصم 5 الاف",
    "قطعتين كل وحدة 25 الف",
    "سعر القطعة 25 الف",
    "الكود 25000",
    "عربون 10 الاف",
    "واصل 45 الف",
    "45 الف ونص",
    "100 دولار و 25000",
    "45000 و 20000",
  ])("مبلغ يحتاج المستخدم: %s", (message) => {
    expect(read(message).codAmount).toBeNull();
  });

  test("المنطقة المكررة تحتاج ذكر المحافظة", () => {
    expect(read("حي الحسين قرب الفرن")).toMatchObject({ governorate: null, areaId: null });
    expect(read("كربلاء حي الحسين")).toMatchObject({ governorate: "karbala", areaId: 3 });
  });

  test("منطقتان في الرسالة، أو منطقة ليست من المحافظة المذكورة: لا اختيار", () => {
    expect(read("المنصور او الكراده")).toMatchObject({ governorate: null, areaId: null });
    expect(read("البصرة المنصور")).toMatchObject({ governorate: "basra", areaId: null });
  });

  test("التحية ليست منطقة، والعنوان والبضاعة ليسا اسماً", () => {
    expect(read("السلام عليكم").areaId).toBeNull();
    expect(read("بغداد المنصور شارع رمضان 07705550121").name).toBeNull();
    expect(read("حذاء رياضي\nعلي حسن\n07705550121").name).toBeNull();
    expect(read("حذاء رياضي\nالاسم: علي حسن\n07705550121").name).toBe("علي حسن");
  });

  test("رسالة بلا شيء مفهوم لا تملأ شيئاً", () => {
    expect(Object.values(read("مرحبا، متوفر؟ 👍")).every((value) => value === null)).toBe(true);
  });
});
