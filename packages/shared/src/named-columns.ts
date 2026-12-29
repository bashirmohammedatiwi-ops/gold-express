/** ملف لا نعرف قالبه: أعمدته تُعرف بأسمائها الشائعة، وقد يسبق عناوينه اسم الشركة أو التاريخ */
import { simplify } from "./arabic-text.ts";

export type NamedFields<Field extends string> = Record<
  Field,
  { label: string; names: readonly string[]; foreign: readonly string[] }
>;
/** رقم العمود من الصفر */
export type NamedColumns<Field extends string> = Partial<Record<Field, number>>;

export interface NamedTable<Field extends string> {
  headers: string[];
  columns: NamedColumns<Field>;
  /** line: رقم السطر كما يراه في ملفه */
  rows: { line: number; cells: string[] }[];
}

const keyOf = (header: string): string =>
  simplify(header)
    .toLowerCase()
    .replace(/\(.*?\)|[:*_\-./#]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(^| )ال/g, "$1");

export const isSameHeader = (a: string, b: string): boolean => keyOf(a) === keyOf(b);

const HEADER_WITHIN = 10;
/** كلمة واحدة تعرفها صدفة، واثنتان لا */
const ENOUGH_HEADERS = 2;

/** لكل نوع من الملفات أسماء أعمدته */
export function namedColumns<Field extends string>(fields: NamedFields<Field>) {
  const codes = Object.keys(fields) as Field[];
  const byName = new Map<string, Field>(
    codes.flatMap((field) => {
      const { label, names, foreign } = fields[field];
      return [label, ...names, ...foreign].map((name) => [keyOf(name), field] as const);
    }),
  );
  const fieldNamed = (name: string): Field | undefined => byName.get(keyOf(name));

  /** أول عمود يحمل اسم الحقل هو له */
  function columnsOf(headers: readonly string[]): NamedColumns<Field> {
    const columns: NamedColumns<Field> = {};
    for (const [index, header] of headers.entries()) {
      const field = fieldNamed(header);
      if (field) columns[field] ??= index;
    }
    return columns;
  }

  /** العناوين وما بعدها. ملف بلا عناوين تُسمى أعمدته بأول ما فيها */
  function readTable(lines: readonly string[][]): NamedTable<Field> {
    const filled = lines
      .map((cells, index) => ({ line: index + 1, cells: cells.map((cell) => cell.trim()) }))
      .filter(({ cells }) => cells.some((cell) => cell !== ""));
    const at = filled.slice(0, HEADER_WITHIN).reduce(
      (best, { cells }, index) => {
        const found = Object.keys(columnsOf(cells)).length;
        return found > best.found ? { index, found } : best;
      },
      { index: -1, found: ENOUGH_HEADERS - 1 },
    ).index;
    const width = Math.max(0, ...filled.map(({ cells }) => cells.length));
    const named = filled[at]?.cells ?? [];
    const sample = filled[at + 1]?.cells ?? [];
    return {
      headers: Array.from(
        { length: width },
        (_, i) => named[i] || `العمود ${i + 1}${sample[i] ? `: ${sample[i]}` : ""}`,
      ),
      columns: columnsOf(named),
      rows: filled.slice(at + 1),
    };
  }

  return { fieldNamed, columnsOf, readTable };
}
