import { describe, expect, test } from "vitest";
import { looksInThousands, readTable, readUploadRow } from "./shipment-upload.ts";

describe("الأعمدة", () => {
  test("العناوين بالعربية، ولو سبقها اسم المتجر", () => {
    const table = readTable([
      ["طلبات متجر السلام", "", ""],
      ["", "", ""],
      ["ت", "رقم الهاتف", "العنوان", "المبلغ (د.ع)", "المحافظة", "لون"],
      ["1", "07701234567", "حي السعد", "45000", "النجف", "أحمر"],
    ]);
    expect(table.columns).toEqual({ phone: 1, address: 2, amount: 3, province: 4 });
    expect(table.headers).toEqual([
      "ت",
      "رقم الهاتف",
      "العنوان",
      "المبلغ (د.ع)",
      "المحافظة",
      "لون",
    ]);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]?.line).toBe(4);
  });
  test("العناوين بالإنكليزية كما تخرج من المتاجر", () => {
    const { columns } = readTable([
      ["Order ID", "Shipping Name", "Shipping_Phone", "Shipping City", "Address 1", "Total"],
    ]);
    expect(columns).toEqual({
      reference: 0,
      name: 1,
      phone: 2,
      province: 3,
      address: 4,
      amount: 5,
    });
  });
  test("عمودان بالاسم نفسه: الأول، والهاتف الثاني باسمه", () => {
    const { columns } = readTable([["الهاتف", "الهاتف 2", "الهاتف", "العنوان"]]);
    expect(columns).toEqual({ phone: 0, phone2: 1, address: 3 });
  });
  test("ملف بلا عناوين لا يضيع أول أسطره", () => {
    const table = readTable([["علي", "07701234567", "النجف", "45000"]]);
    expect(table.columns).toEqual({});
    expect(table.headers[1]).toBe("العمود 2: 07701234567");
    expect(table.rows).toHaveLength(1);
  });
  test("ملف فارغ", () => expect(readTable([[""], []]).rows).toEqual([]));
});

describe("السطر", () => {
  const columns = {
    ...{ phone: 0, province: 1, address: 2, amount: 3, value: 4, pieces: 5, reference: 6 },
  };
  const read = (cells: string[], inThousands = false) => readUploadRow(cells, columns, inThousands);

  test("يُقرأ كما كُتب، ولو أكل Excel صفر الهاتف", () => {
    const { shipment } = read([
      "7701234567",
      "نجف",
      "حي السعد، قرب الجامع",
      "45,000 د.ع",
      "",
      "",
      "A-1",
    ]);
    expect(shipment).toMatchObject({
      ...{ recipientPhone: "07701234567", governorate: "najaf", address: "حي السعد، قرب الجامع" },
      ...{ codAmount: 45_000, declaredValue: null, pieces: 1, reference: "A-1", area: null },
    });
  });
  test("الأرقام العربية وكلمة ألف", () => {
    const { shipment } = read(["٠٧٧٠١٢٣٤٥٦٧", "بغداد", "الكرادة", "٤٥ ألف", "", "٢"]);
    expect(shipment).toMatchObject({ recipientPhone: "07701234567", codAmount: 45_000, pieces: 2 });
  });
  test("المحافظة من أول العنوان إذا لا عمود لها", () => {
    const { shipment } = read(["07701234567", "", "البصرة - العشار", "45000"]);
    expect(shipment?.governorate).toBe("basra");
  });
  test("المبالغ بالألف إذا قال ذلك، والكاملة تبقى", () => {
    expect(read(["07701234567", "بغداد", "الكرادة", "45"], true).shipment?.codAmount).toBe(45_000);
    expect(read(["07701234567", "بغداد", "الكرادة", "35.5"], true).shipment?.codAmount).toBe(
      35_500,
    );
    expect(read(["07701234567", "بغداد", "الكرادة", "45000"], true).shipment?.codAmount).toBe(
      45_000,
    );
    expect(read(["07701234567", "بغداد", "الكرادة", "0", "20"], true).shipment).toMatchObject({
      ...{ codAmount: 0, declaredValue: 20_000 },
    });
  });
  test.each([
    [["", "بغداد", "الكرادة", "45000"], "هاتف الزبون فارغ"],
    [["0770123", "بغداد", "الكرادة", "45000"], /^هاتف الزبون: رقم الموبايل غير صحيح/],
    [["07701234567", "", "الكرادة", "45000"], "المحافظة فارغة"],
    [["07701234567", "دمشق", "الكرادة", "45000"], "لا نعرف محافظة باسم «دمشق»"],
    [["07701234567", "بغداد", "", "45000"], /^العنوان: /],
    [["07701234567", "بغداد", "الكرادة", ""], "المبلغ فارغ. اكتب 0 إذا كانت مدفوعة"],
    [["07701234567", "بغداد", "الكرادة", "45"], "45 أم 45,000؟ اكتب المبلغ كاملاً"],
    [["07701234567", "بغداد", "الكرادة", "45,100"], "المبلغ من مضاعفات 250"],
    [["07701234567", "بغداد", "الكرادة", "20-30"], "المبلغ: لم نفهم «20-30»"],
    [["07701234567", "بغداد", "الكرادة", "-5000"], "المبلغ: لم نفهم «-5000»"],
    [["07701234567", "بغداد", "الكرادة", "0"], "اكتب قيمة البضاعة، لأن الشحنة بلا مبلغ"],
    [["07701234567", "بغداد", "الكرادة", "45000", "50100"], "قيمة البضاعة: المبلغ من مضاعفات 250"],
    [["07701234567", "بغداد", "الكرادة", "45000", "", "كثير"], /^عدد القطع: /],
  ])("مرفوض: %j", (cells, problem) => {
    const { shipment, problem: said } = read(cells);
    expect(shipment).toBeNull();
    if (typeof problem === "string") expect(said).toBe(problem);
    else expect(said).toMatch(problem);
  });
});

describe("المبالغ بالألف", () => {
  const rows = (...amounts: string[]) => amounts.map((amount, line) => ({ line, cells: [amount] }));
  test("كلها صغيرة", () =>
    expect(looksInThousands(rows("45", "30", ""), { amount: 0 })).toBe(true));
  test("بعضها كامل", () =>
    expect(looksInThousands(rows("45", "30000"), { amount: 0 })).toBe(false));
  test("مدفوعة كلها", () => expect(looksInThousands(rows("0"), { amount: 0 })).toBe(false));
});
