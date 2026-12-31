import { isShipmentNumber, normalizeCode, readCsv } from "@dahab/shared";

export const NUMBER_FILES = ".xlsx,.csv,.txt";
/** ملف أرقام صغير دائماً. ما هو أكبر ليس ملف أرقام، وفتحه يوقف المتصفح */
const MOST_BYTES = 5 * 1024 * 1024;

const startsWith = (bytes: Uint8Array, ...start: number[]) =>
  start.every((byte, at) => bytes[at] === byte);

/** Excel العربي يحفظ CSV بترميز ويندوز، و«Unicode Text» بـUTF-16، وغيره بـUTF-8 */
function textOf(bytes: Uint8Array): string {
  if (startsWith(bytes, 0xff, 0xfe)) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1256").decode(bytes);
  }
}

async function linesOf(file: File): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!startsWith(bytes, 0x50, 0x4b)) return readCsv(textOf(bytes));
  // لا تُحمَّل إلا لمن فتح ملفاً. نسختها الأخرى تفتح خيطاً من عنوان لا تسمح به حماية الصفحة
  const { readSheet } = await import("read-excel-file/universal-single-thread");
  const rows = await readSheet(bytes.buffer);
  return rows.map((cells) => cells.map((cell) => (cell === null ? "" : String(cell))));
}

const isNumber = (cell: string) => isShipmentNumber(normalizeCode(cell));

/** العمود الذي فيه أكثر أرقام الشحنات، من أول رقم فيه: ما فوقه عنوان. null إذا لا رقم في الملف */
export function numbersColumn(lines: readonly string[][]): string[] | null {
  const counts = new Map<number, number>();
  for (const cells of lines) {
    for (const [at, cell] of cells.entries()) {
      if (isNumber(cell)) counts.set(at, (counts.get(at) ?? 0) + 1);
    }
  }
  let best: { at: number; count: number } | null = null;
  for (const [at, count] of counts) if (count > (best?.count ?? 0)) best = { at, count };
  if (!best) return null;
  const { at } = best;
  const cells = lines.map((line) => (line[at] ?? "").trim());
  return cells.slice(cells.findIndex(isNumber)).filter(Boolean);
}

/** ما في الملف من أرقام الشحنات، ليراجعها قبل الفحص. لا يخرج الملف من جهازه */
export async function readNumbers(file: File): Promise<string[]> {
  if (file.size > MOST_BYTES)
    throw new Error("الملف أكبر من ملف أرقام. اترك فيه عمود الأرقام وحده");
  if (/\.xls$/i.test(file.name)) {
    throw new Error("هذه نسخة Excel قديمة. افتحها واحفظها بصيغة xlsx");
  }
  const lines = await linesOf(file).catch(() => {
    throw new Error("لم نستطع فتح الملف. احفظه بصيغة xlsx أو CSV وجرّب من جديد");
  });
  const numbers = numbersColumn(lines);
  if (!numbers) throw new Error("لا أرقام شحنات في هذا الملف. تأكد أنها في أول ورقة منه");
  return numbers;
}
