import { describe, expect, test } from "vitest";
import {
  OPENING_FILE_KINDS,
  type OpeningFileKind,
  type OpeningRow,
  openingTemplate,
  readOpeningFile,
} from "./opening-files.ts";

function rowsOf<K extends OpeningFileKind>(kind: K, ...lines: string[][]): OpeningRow<K>[] {
  const read = readOpeningFile(kind, [["ذهب اكسبرس"], openingTemplate(kind).headers, ...lines]);
  if ("missing" in read) throw new Error(read.missing);
  return read.rows;
}
/** مثال القالب، وقد تغيرت فيه خانات بأسماء أعمدتها */
function line(kind: OpeningFileKind, over: Record<string, string> = {}): string[] {
  const { headers, sample } = openingTemplate(kind);
  return headers.map((header, i) => over[header] ?? sample[i] ?? "");
}
const problemOf = (kind: OpeningFileKind, over: Record<string, string>) =>
  rowsOf(kind, line(kind, over))[0]?.problem;

describe("ملفات النقل", () => {
  test.each(OPENING_FILE_KINDS)("مثال قالب %s نفسه يُقرأ", (kind) => {
    expect(rowsOf(kind, line(kind))[0]).toMatchObject({ line: 3, problem: null });
  });

  test("الشحنة بحقولها", () => {
    const over = { المكان: "الطريق إلى البصرة", "رقم الشحنة القديم": " j-٥٥ ", المبلغ: "60,000" };
    expect(rowsOf("shipments", line("shipments", over))[0]?.fields).toMatchObject({
      oldNumber: "J-55",
      cash: 60_000,
      fee: 5000,
      place: { at: "road", branch: "البصرة" },
      direction: "forward",
      returnFeeCharged: false,
      createdOn: "2026-12-20",
    });
  });

  test("ما لا يُقرأ بوضوح يُرفض بسببه", () => {
    expect(problemOf("shipments", { المبلغ: "ستين" })).toBe("المبلغ: لم نفهم «ستين»");
    expect(problemOf("shipments", { المبلغ: "" })).toBe("المبلغ: فارغ");
    expect(problemOf("shipments", { المبلغ: "-60000" })).toMatch(/سالباً/);
    expect(problemOf("shipments", { المكان: "عندنا" })).toMatch(/^المكان: اكتب/);
    expect(problemOf("shipments", { المحافظة: "باريس" })).toMatch(/باريس/);
    expect(problemOf("shipments", { "تاريخ الإنشاء": "31/02/2026" })).toMatch(/26\/12\/2026/);
    expect(problemOf("staff", { الهاتف: "123" })).toMatch(/الموبايل/);
  });

  test("ما على التاجر سالب", () => {
    const [row] = rowsOf("dues", line("dues", { "الصافي (سالب إذا كان عليه)": "-40,000" }));
    expect(row?.fields?.net).toBe(-40_000);
  });

  test("ملف بلا عمود من القالب يُرد كله، والسطر الفارغ لا يُقرأ", () => {
    const { headers, sample } = openingTemplate("staff");
    expect(readOpeningFile("staff", [headers.slice(0, 2), sample])).toEqual({ missing: "العمل" });
    expect(rowsOf("staff", ["", "", ""], line("staff"))).toHaveLength(1);
  });
});
