import { describe, expect, test } from "vitest";
import { saidConditions } from "./shipment-conditions.ts";
import { readShipmentSentence } from "./shipment-sentence.ts";

const KNOWN = {
  branches: [
    { id: 1, name: "النجف" },
    { id: 2, name: "البصرة" },
    { id: 3, name: "فرع أربيل" },
  ],
  couriers: [{ id: "c-1", name: "حسين كاظم" }],
};
const read = (text: string) => readShipmentSentence(text, KNOWN);

describe("جملة الموظف تصير فلاتر", () => {
  test.each([
    [
      "راجعة البصرة منذ 3 أيام",
      { direction: "return", open: "true", atBranchId: "2", idleDays: "3" },
    ],
    [
      "سلمت اليوم فوق 100 ألف",
      { deliveredFrom: "today", deliveredTo: "today", minAmount: "100000" },
    ],
    ["المتأخرة في مخزن النجف", { late: "true", atBranchId: "1", status: "at_warehouse" }],
    ["متأخرة ٣ أيام", { idleDays: "3" }],
    ["في المخزن منذ أكثر من ٢٥ ساعة في البصرة", { idleHours: "25", atBranchId: "2" }],
    ["مع المندوب أكثر من ٧٢ ساعة", { withCourierHours: "72" }],
    ["مع المندوبين فوق 48 ساعة في النجف", { withCourierHours: "48", atBranchId: "1" }],
    ["لا يرد في البصرة", { reason: "no_answer", atBranchId: "2" }],
    ["مع المندوب حسين كاظم", { courierId: "c-1" }],
    ["مع المندوب", { status: "out_for_delivery" }],
    ["مؤجلة", { postponed: "today" }],
    ["مؤجلة إلى الغد", { postponed: "later" }],
    ["من النجف إلى البصرة", { fromBranchId: "1", governorate: "basra" }],
    ["مرت على مخزن النجف", { passedBranchId: "1" }],
    ["مرّت بالبصرة راجعة", { passedBranchId: "2", direction: "return", open: "true" }],
    ["إلى فرع البصرة", { toBranchId: "2" }],
    ["من اربيل وبلا منطقة", { fromBranchId: "3", needsArea: "true" }],
    ["بدون ملصق للبصرة", { unprinted: "true", governorate: "basra" }],
    ["الموصل اخر 7 ايام", { governorate: "nineveh", createdFrom: "today-6", createdTo: "today" }],
    ["المسلّمة آخر أسبوع", { deliveredFrom: "today-6", deliveredTo: "today" }],
    ["مالها عند المندوب", { money: "courier" }],
    ["نقدها لم يُعدّ في النجف", { money: "courier", atBranchId: "1" }],
    ["فلوسها في فرع البصرة", { money: "branch", atBranchId: "2" }],
    ["مالها في الطريق", { money: "to_company" }],
    ["مالها خرج إلى التاجر", { money: "to_merchant" }],
    ["مالها في صندوق الإدارة", { money: "company" }],
    [
      "لم يُدفع للتاجر وسلمت أمس",
      { money: "owed", deliveredFrom: "today-1", deliveredTo: "today-1" },
    ],
    ["مدفوعة للتاجر", { money: "paid" }],
    ["مالها عند شركة التوصيل", { money: "carrier" }],
    ["دفعة 12", { payoutId: "12" }],
    ["إقفال المندوب رقم 5", { closingId: "5" }],
    ["استلام نقد المندوب رقم 5", { closingId: "5" }],
    ["في الرحلة ٧", { tripId: "7" }],
    ["دخلت المخزن أمس", { storedFrom: "today-1", storedTo: "today-1" }],
    ["تحركت آخر 3 أيام", { movedFrom: "today-2", movedTo: "today" }],
    ["دخلت مخزن النجف", { passedBranchId: "1" }],
    ["بين 3 محاولات تحت 25,000 دينار", { minAttempts: "3", maxAmount: "25000", q: "بين" }],
  ])("%s", (text, filters) => {
    expect(read(text)).toEqual(filters);
  });

  test("ما لم يُفهم يبقى بحثاً بحروفه كما كُتبت، فالأسماء في القاعدة بهمزاتها", () => {
    expect(read("دار الأناقة")).toEqual({ q: "دار الأناقة" });
    expect(read("راجعة تاجر دار الأناقة")).toEqual({
      ...{ direction: "return", open: "true", q: "دار الأناقة" },
    });
    expect(read("07701234567")).toEqual({ q: "07701234567" });
    expect(read(" 0770-123 4567 ")).toEqual({ q: "0770-123 4567" });
  });

  test("اسم تاجر فيه اسم مدينة يبقى اسماً، والمدينة وحدها أو بعد «في» مكان", () => {
    expect(read("أزياء ليان النجف")).toEqual({ q: "أزياء ليان النجف" });
    expect(read("أزياء ليان في النجف")).toEqual({ q: "أزياء ليان", atBranchId: "1" });
    expect(read("النجف")).toEqual({ atBranchId: "1" });
    expect(read("راجعة ليان النجف")).toMatchObject({
      direction: "return",
      atBranchId: "1",
      q: "ليان",
    });
  });

  test("كلمة داخل كلمة لا تُفهم: بصراوي ليست البصرة", () => {
    expect(read("محل بصراوي")).toEqual({ q: "محل بصراوي" });
    expect(read("النجفي")).toEqual({ q: "النجفي" });
  });
});

describe("الفلاتر تُقرأ جملاً", () => {
  const say = (values: Parameters<typeof saidConditions>[0]) =>
    saidConditions(values, (_, id) => (id === "2" ? "البصرة" : undefined)).map(({ text }) => text);

  test("المدى جملة واحدة، واليوم باسمه", () => {
    expect(say({ deliveredFrom: "today", deliveredTo: "today" })).toEqual(["سُلّمت اليوم"]);
    expect(say({ createdFrom: "today-6", createdTo: "today" })).toEqual(["أُضيفت آخر 7 أيام"]);
    expect(say({ createdFrom: "2026-01-01", createdTo: "2026-01-05" })).toEqual([
      "أُضيفت من 1 كانون الثاني 2026 إلى 5 كانون الثاني 2026",
    ]);
    expect(say({ minAmount: "50000", maxAmount: "100000" })).toEqual([
      "مبلغها بين 50,000 و100,000",
    ]);
    expect(say({ minAmount: "50000" })).toEqual(["مبلغها 50,000 فأكثر"]);
    expect(say({ storedFrom: "today-1", storedTo: "today-1" })).toEqual(["دخلت المخزن أمس"]);
    expect(say({ movedFrom: "today" })).toEqual([expect.stringContaining("آخر حركتها من")]);
  });

  test("المال ومستنداته جمل تُفهم وحدها", () => {
    expect(say({ money: "to_company", payoutId: "12", closingId: "5", tripId: "7" })).toEqual([
      "مالها في الطريق إلى الإدارة",
      "في دفعة التاجر 12",
      "في استلام نقد المندوب 5",
      "حُمّلت في الرحلة 7",
    ]);
  });

  test("كلمة فرع لا تتكرر لفرع اسمه يبدأ بها", () => {
    const named = saidConditions({ fromBranchId: "3" }, () => "فرع أربيل");
    expect(named.map(({ text }) => text)).toEqual(["من فرع أربيل"]);
  });

  test("ما لم يصل اسمه بعد نقول ما هو، ولا نكتب رقمه", () => {
    expect(say({ atBranchId: "2", merchantId: "9", idleDays: "2" })).toEqual([
      "موجودة في فرع البصرة",
      "التاجر…",
      "بلا حركة منذ يومين",
    ]);
  });
});
