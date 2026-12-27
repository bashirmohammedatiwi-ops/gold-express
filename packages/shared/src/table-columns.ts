/**
 * جدول على قالب منا: كل عمود يُعرف باسمه، وله قراءته. ما لا يُقرأ بوضوح يُرفض سطره بسببه،
 * ولا نخمّن رقماً.
 */
import { z } from "zod";
import { simplify } from "./arabic-text.ts";
import { amount } from "./contracts/fields.ts";
import { writtenAmount } from "./customer-message.ts";
import { governorateNamed } from "./written-place.ts";

/** خانة لا تُقرأ. سببها يقرؤه من رفع الملف */
export const problem = (ctx: z.RefinementCtx, message: string): never => {
  ctx.addIssue({ code: "custom", message });
  return z.NEVER;
};

export const moneyIn = (written: string): number =>
  written.startsWith("-")
    ? -writtenAmount(written.slice(1).trim())
    : writtenAmount(written.replace(/\s*د\.?\s*ع\.?$/, ""));
export const money = z.string().transform((written, ctx) => {
  if (written === "") return problem(ctx, "فارغ");
  const value = moneyIn(simplify(written));
  return Number.isInteger(value) && Math.abs(value) <= 1_000_000_000
    ? value
    : problem(ctx, `لم نفهم «${written}»`);
});
export const positive = money.pipe(amount);
export const province = z
  .string()
  .transform((written, ctx) => governorateNamed(written) ?? problem(ctx, `لا نعرف «${written}»`));

/** العمود: اسمه في القالب، ومثاله، وكيف يُقرأ */
export const column = <T extends z.ZodType<unknown, string | null>>(
  label: string,
  sample: string,
  reads: T,
) => ({
  label,
  sample,
  reads,
});
export type Columns = Record<
  string,
  { label: string; sample: string; reads: z.ZodType<unknown, string | null> }
>;

/** صف العناوين ومثال القالب */
export const templateOf = (columns: Columns) => ({
  headers: Object.values(columns).map(({ label }) => label),
  sample: Object.values(columns).map(({ sample }) => sample),
});

export interface TableRow<Fields> {
  /** رقم السطر كما يراه في ملفه */
  line: number;
  cells: string[];
  fields: Fields | null;
  problem: string | null;
}

/** قبل العناوين قد يأتي اسم الشركة وتاريخ الملف. يرجع اسم أول عمود ناقص إذا لم يكن على القالب */
export function readTable<Fields>(
  columns: Columns,
  lines: readonly string[][],
): { missing: string } | { rows: TableRow<Fields>[] } {
  const { headers } = templateOf(columns);
  const plain = lines.map((cells) => cells.map((cell) => cell.trim()));
  const at = plain.findIndex((cells) => headers.filter((h) => cells.includes(h)).length > 1);
  const written = plain[at] ?? [];
  const missing = headers.find((header) => !written.includes(header));
  if (missing) return { missing };
  const places = headers.map((header) => written.indexOf(header));
  const rows = plain.flatMap((cells, index) => {
    if (index <= at || cells.every((cell) => cell === "")) return [];
    const kept = places.map((column) => cells[column] ?? "");
    return { line: index + 1, cells: kept, ...readRow<Fields>(columns, kept) };
  });
  return { rows };
}

function readRow<Fields>(
  columns: Columns,
  cells: readonly string[],
): Pick<TableRow<Fields>, "fields" | "problem"> {
  const fields: Record<string, unknown> = {};
  for (const [index, [field, { label, reads }]] of Object.entries(columns).entries()) {
    const read = reads.safeParse(cells[index] ?? "");
    if (!read.success)
      return { fields: null, problem: `${label}: ${read.error.issues[0]?.message}` };
    fields[field] = read.data;
  }
  return { fields: fields as Fields, problem: null };
}
