/** ملف التاجر يصير أسطراً من النصوص. Excel الحديث أو CSV، ومن أي برنامج خرج */
import { UPLOAD_LIMITS } from "@dahab/shared";
import { strFromU8, unzipSync, zipSync } from "fflate";
// نسخته الأخرى تفتح خيطاً من عندها، فلا يصل إليه حد ذاكرة خيطنا
import { type CellValue, readSheet } from "read-excel-file/universal-single-thread";

/** ملف صغير مضغوط قد يصير أضعاف ذاكرة السيرفر */
const MOST_UNPACKED = 30 * 1024 * 1024;
/** خانات الجدول من أوله إلى أبعد خانة مكتوبة. ملف بألف سطر وستين عموداً فيه 60 ألفاً */
const MOST_CELLS = 2_000_000;

/** سببه يقرؤه التاجر ويستطيع أن يصلحه */
export class TableRefused extends Error {}

const startsWith = (bytes: Uint8Array, ...start: number[]) =>
  start.every((byte, i) => bytes[i] === byte);
export const isXlsx = (bytes: Uint8Array): boolean => startsWith(bytes, 0x50, 0x4b);
/** ‎.xls من Excel قبل 2007 */
export const isOldExcel = (bytes: Uint8Array): boolean => startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0);

/** يفكه بحجمه المكتوب فيه لا أكثر، ثم يعيد جمعه بلا ضغط، فلا تفك المكتبة ما هو أكبر منه */
function safely(bytes: Uint8Array): Buffer {
  let size = 0;
  const parts = unzipSync(bytes, {
    filter: ({ originalSize }) => {
      size += originalSize;
      if (size > MOST_UNPACKED) throw new Error("the file is too big when unpacked");
      return true;
    },
  });
  for (const [path, bytes] of Object.entries(parts)) {
    if (path.startsWith("xl/worksheets/")) assertClose(strFromU8(bytes));
  }
  return Buffer.from(zipSync(parts, { level: 0 }));
}

/** المكتبة تملأ كل ما بين أول الجدول وآخر خانة، فخانة واحدة في آخر الورقة تملأ الذاكرة */
function assertClose(sheet: string): void {
  let [lastRow, lastColumn] = [0, 0];
  // المنسقة بلا كتابة لا تُحسب. تتركها البرامج في آخر الورقة كثيراً
  for (const [, letters = "", row] of sheet.matchAll(
    /<c\s[^>]*?\br=["']([A-Z]+)(\d+)["'][^>]*(?<!\/)>(?!<\/c>)/g,
  )) {
    lastRow = Math.max(lastRow, Number(row));
    lastColumn = Math.max(lastColumn, columnOf(letters));
    if (lastRow * lastColumn > MOST_CELLS) {
      throw new TableRefused(`الخانة ${letters}${row} مكتوبة بعيداً عن الجدول. امسحها ثم ارفعه`);
    }
  }
}

const columnOf = (letters: string): number =>
  [...letters].reduce((column, letter) => column * 26 + letter.charCodeAt(0) - 64, 0);

const textOf = (value: CellValue | null): string => {
  if (value === null) return "";
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
};

/** ما لا تقبله القاعدة لا يصل إليها، وما هو أطول من أي حقل لا يُحفظ */
const kept = (cells: string[]): string[] =>
  cells
    .slice(0, UPLOAD_LIMITS.columns)
    .map((cell) => cell.replaceAll("\0", "").slice(0, UPLOAD_LIMITS.cell));

export async function readTableFile(bytes: Uint8Array): Promise<string[][]> {
  if (!isXlsx(bytes)) return readCsv(decode(bytes)).map(kept);
  const lines = await readSheet(safely(bytes));
  return lines.map((cells) => kept(cells.map(textOf)));
}

/** Excel العربي يحفظ CSV بترميز ويندوز، و«Unicode Text» بـUTF-16، وغيره بـUTF-8 */
function decode(bytes: Uint8Array): string {
  if (startsWith(bytes, 0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1256").decode(bytes);
  }
}

/** الفاصل يختلف بلغة الجهاز. الذي يتكرر أكثر في أول سطر هو الفاصل */
function separatorOf(text: string): string {
  const [first = ""] = text.split("\n", 1);
  const count = (separator: string) => first.split(separator).length;
  return [",", ";", "\t"].reduce((best, next) => (count(next) > count(best) ? next : best));
}

/** داخل علامتي اقتباس قد يأتي الفاصل وسطر جديد، والعلامة نفسها مكررة */
export function readCsv(text: string): string[][] {
  const separator = separatorOf(text);
  const cell = new RegExp(
    `(?:"((?:[^"]|"")*)"|(?!")([^${separator}\\n]*))(${separator}|\\n|$)`,
    "gy",
  );
  const lines: string[][] = [[]];
  const plain = text.replace(/\r\n?/g, "\n");
  for (let isMore = true; isMore; ) {
    const found = cell.exec(plain);
    if (!found) throw new Error("a quote is not closed");
    const [, quoted, bare = "", end] = found;
    lines.at(-1)?.push(quoted?.replaceAll('""', '"') ?? bare);
    if (end === "\n") lines.push([]);
    isMore = end !== "";
  }
  return lines;
}
