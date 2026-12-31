import { randomBytes } from "node:crypto";
import { readCsv } from "@dahab/shared";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, test } from "vitest";
import writeXlsxFile from "write-excel-file/node";
import { readTableFile } from "./table-file.ts";

const bytesOf = (text: string) => new TextEncoder().encode(text);

test("Excel: الأرقام والتواريخ والخانات الفارغة نصوص", async () => {
  const file = await writeXlsxFile([
    [{ value: "الهاتف" }, { value: "المبلغ" }, { value: "اليوم" }, { value: "ملاحظة" }],
    [
      { value: 7701234567, type: Number },
      { value: 45_000, type: Number, format: "#,##0" },
      { value: new Date("2026-12-26T00:00:00Z"), type: Date, format: "yyyy-mm-dd" },
      null,
    ],
  ]).toBuffer();
  expect(await readTableFile(file)).toEqual([
    ["الهاتف", "المبلغ", "اليوم", "ملاحظة"],
    ["7701234567", "45000", "2026-12-26", ""],
  ]);
});

test("ملف صغير يصير ضخماً عند فكه لا يُقرأ", async () => {
  const bomb = zipSync({ "xl/worksheets/sheet1.xml": new Uint8Array(40 * 1024 * 1024) });
  expect(bomb.length).toBeLessThan(100_000);
  await expect(readTableFile(bomb)).rejects.toThrow("too big");
});

describe("خانة في آخر الورقة", () => {
  /** جدول من سطرين، وخانته الأخيرة B2 منقولة إلى مكان آخر */
  const moved = async (place: string, change = (cell: string) => cell) => {
    const file = await writeXlsxFile([
      [{ value: "الهاتف" }, { value: "المبلغ" }],
      [{ value: "0770" }, { value: "45000" }],
    ]).toBuffer();
    const parts = unzipSync(file);
    const path = "xl/worksheets/sheet1.xml";
    const row = place.replace(/\D/g, "");
    const sheet = strFromU8(parts[path] ?? new Uint8Array())
      .replace('<row r="2"', `<row r="${row}"`)
      .replace(/<c r="A2".*?<\/c>/, "")
      .replace(/<c r="B2".*?<\/c>/, (cell) => change(cell.replace("B2", place)));
    expect(sheet).toContain(place);
    return zipSync({ ...parts, [path]: strToU8(sheet) });
  };
  test.each(["XFD1048576", "XFD2000", "A999999999"])("مكتوبة في %s", async (place) => {
    await expect(readTableFile(await moved(place))).rejects.toThrow(`الخانة ${place} مكتوبة`);
  });
  test("منسقة بلا كتابة، كما تتركها بعض البرامج", async () => {
    const file = await moved("XFD1048576", () => '<c r="XFD1048576" s="0"/>');
    expect(await readTableFile(file)).toEqual([["الهاتف", "المبلغ"]]);
  });
});

describe("CSV", () => {
  test("فاصل واقتباس وسطر داخل الخانة", () => {
    expect(readCsv('a,b,c\r\n1,"حي السعد, ""الشارع""\nقرب الجامع",\r\n')).toEqual([
      ["a", "b", "c"],
      ["1", 'حي السعد, "الشارع"\nقرب الجامع', ""],
      [""],
    ]);
  });
  test("آخر خانة فارغة لا تضيع", () =>
    expect(readCsv("a,b\n1,")).toEqual([
      ["a", "b"],
      ["1", ""],
    ]));
  test("الفاصلة المنقوطة والجدولة", () => {
    expect(readCsv("a;b\n1,5;2")).toEqual([
      ["a", "b"],
      ["1,5", "2"],
    ]);
    expect(readCsv("a\tb")).toEqual([["a", "b"]]);
  });
  test("علامة اقتباس لم تُغلق", () => expect(() => readCsv('a,b\n"x,1')).toThrow("quote"));
  test("بترميز ويندوز العربي كما يحفظه Excel", async () => {
    // «هاتف» بترميز windows-1256
    const file = Uint8Array.from([0xe5, 0xc7, 0xca, 0xdd, 0x2c, 0x31]);
    expect(await readTableFile(file)).toEqual([["هاتف", "1"]]);
  });
  test("«Unicode Text» من Excel", async () => {
    const file = Buffer.from("\ufeffالهاتف\tالمبلغ", "utf16le");
    expect(await readTableFile(file)).toEqual([["الهاتف", "المبلغ"]]);
  });
  test("UTF-8 وفي أوله علامته", async () => {
    expect(await readTableFile(bytesOf("\ufeffالهاتف,المبلغ"))).toEqual([["الهاتف", "المبلغ"]]);
  });
  test("ملف ليس جدولاً لا يُسقط القارئ", async () => {
    const lines = await readTableFile(randomBytes(2000)).catch(() => []);
    expect(lines.flat().join("")).not.toContain("\0");
  });
});
