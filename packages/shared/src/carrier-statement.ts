/**
 * كشف الشركة: ملفها بأسماء أعمدتها هي، وكل سطر فيه كما كتبته. ما لا يُقرأ بوضوح يعود سبباً
 * يقرؤه من رفعه، لا رقماً نخمنه.
 */
import { simplify } from "./arabic-text.ts";
import type { CarrierMeaning } from "./carriers.ts";
import { writtenAmount } from "./customer-message.ts";
import { LEAST_AMOUNT } from "./merchant-shipment.ts";
import { isSameHeader, type NamedColumns, namedColumns } from "./named-columns.ts";

const FIELDS = {
  number: {
    label: "رقم الشحنة",
    names: ["الشحنة", "رقم الوصل", "الوصل", "الباركود", "رقم الطلب", "المرجع", "رقم المرجع"],
    foreign: ["number", "shipment", "reference", "barcode", "tracking number", "order id", "order"],
  },
  theirNumber: {
    label: "رقمها عند الشركة",
    names: ["رقم الشركة", "رقمها عندنا", "رقمنا"],
    foreign: ["your number", "company number"],
  },
  state: {
    label: "الحالة",
    names: ["حالة الشحنة", "حالة الطلب", "حالة الوصل", "الحالة", "الحال", "النتيجة"],
    foreign: ["status", "state"],
  },
  cash: {
    label: "المبلغ المقبوض",
    names: ["المبلغ", "المقبوض", "المبلغ المستلم", "المبلغ الكلي", "مبلغ الوصل", "التحصيل"],
    foreign: ["amount", "cod", "cod amount", "collected", "cash", "total"],
  },
  fee: {
    label: "الأجرة",
    names: [
      "أجرتها",
      "أجرة التوصيل",
      "أجور التوصيل",
      "الأجور",
      "التوصيل",
      "سعر التوصيل",
      "العمولة",
    ],
    foreign: ["fee", "delivery fee", "shipping", "charge"],
  },
  day: {
    label: "التاريخ",
    names: ["اليوم", "تاريخ التسليم", "تاريخ الحالة", "تاريخ الواصل"],
    foreign: ["date", "delivered at", "delivery date"],
  },
} as const;
export type StatementField = keyof typeof FIELDS;
export const STATEMENT_FIELD_CODES = Object.keys(FIELDS) as [StatementField, ...StatementField[]];
export const STATEMENT_FIELDS = Object.fromEntries(
  STATEMENT_FIELD_CODES.map((field) => [field, FIELDS[field].label]),
) as Record<StatementField, string>;
export type StatementColumns = NamedColumns<StatementField>;
/** ما سُمّي به كل عمود في ملف سابق لها، فلا يُسأل عنه كل شهر */
export type StatementHeaders = Partial<Record<StatementField, string>>;

export const STATEMENT_LIMITS = { bytes: 2 * 1024 * 1024, rows: 5000, days: 93 } as const;

/** سطر من كشفها. null لما لم تقله */
export interface StatementLine {
  line: number;
  number: string;
  theirNumber: string | null;
  state: string | null;
  cash: number | null;
  fee: number | null;
  day: string | null;
}

const NAMES = namedColumns<StatementField>(FIELDS);

export interface StatementTable {
  headers: string[];
  columns: StatementColumns;
  rows: { line: number; cells: string[] }[];
}
/** remembered يغلب الأسماء الشائعة: اختاره أحد لهذه الشركة */
export function statementTable(
  lines: readonly string[][],
  remembered: StatementHeaders,
): StatementTable {
  const read = NAMES.readTable(lines);
  const table = Object.keys(read.columns).length > 0 ? read : underTitles(read);
  const columns = { ...table.columns };
  for (const field of STATEMENT_FIELD_CODES) {
    const known = remembered[field];
    const at = known === undefined ? -1 : table.headers.findIndex((h) => isSameHeader(h, known));
    if (at < 0) continue;
    for (const other of STATEMENT_FIELD_CODES) if (columns[other] === at) delete columns[other];
    columns[field] = at;
  }
  return { ...table, columns };
}

/** أسماء أعمدته غريبة كلها: أول سطر بلا رقم فيه هو العناوين، فيختار منها من رفعه */
function underTitles(table: StatementTable): StatementTable {
  const at = table.rows.slice(0, TITLES_WITHIN).findIndex(({ cells }) => {
    const written = cells.filter((cell) => cell !== "");
    return written.length > 1 && !written.some((cell) => /\d/.test(simplify(cell)));
  });
  const titles = table.rows[at]?.cells;
  if (!titles) return table;
  return {
    headers: table.headers.map((name, i) => titles[i] || name),
    columns: NAMES.columnsOf(titles),
    rows: table.rows.slice(at + 1),
  };
}
const TITLES_WITHIN = 10;

/** بلا رقم لا نعرف أي شحنة، وبلا حالة ولا مبلغ لا شيء يُطابق */
export const isReadable = ({ number, theirNumber, state, cash }: StatementColumns): boolean =>
  (number !== undefined || theirNumber !== undefined) &&
  (state !== undefined || cash !== undefined);

const CURRENCY = /د\.?\s*ع\.?|دينار(?: عراقي)?|iqd/gi;
const amountOf = (cell: string): number =>
  writtenAmount(simplify(cell).replace(CURRENCY, "").trim());

/** 2026-03-09، أو 9/3/2026 كما يُكتب عندنا: اليوم ثم الشهر */
function dayOf(cell: string): string | null {
  const text = simplify(cell);
  const [, year, month, day] = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text) ?? [];
  const [, day2, month2, year2] = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(text) ?? [];
  const parts = [year ?? year2, month ?? month2, day ?? day2];
  if (parts.some((part) => part === undefined)) return null;
  const iso = parts.map((part) => (part ?? "").padStart(2, "0")).join("-");
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

const MOST_TOLD = 5;
/** أسطر الكشف، أو لماذا لا يُقرأ. سطر المجموع في آخره بلا رقم شحنة، فلا يُحسب */
export function readStatement({ rows, columns }: Pick<StatementTable, "rows" | "columns">): {
  lines: StatementLine[];
  problems: string[];
} {
  const cellOf = (cells: readonly string[], field: StatementField) =>
    cells[columns[field] ?? -1] ?? "";
  const kept = rows.filter(
    ({ cells }) => cellOf(cells, "number") !== "" || cellOf(cells, "theirNumber") !== "",
  );
  const problems: string[] = [];
  const amounts = (field: "cash" | "fee") => {
    const read = kept.map(({ cells }) => {
      const cell = cellOf(cells, field);
      return cell === "" ? null : amountOf(cell);
    });
    const unit = isInThousands(read) ? 1000 : 1;
    return read.map((written, index) => {
      if (written === null) return null;
      const amount = Math.round(written * unit * 100) / 100;
      if (Number.isSafeInteger(amount)) return amount;
      const { line, cells } = kept[index] ?? { line: 0, cells: [] };
      if (problems.length < MOST_TOLD) {
        const what = `${STATEMENT_FIELDS[field]} «${cellOf(cells, field)}»`;
        problems.push(`السطر ${line}: لم نفهم ${what}`);
      }
      return null;
    });
  };
  const cash = amounts("cash");
  const fee = amounts("fee");
  const lines = kept.map(({ line, cells }, index) => {
    const number = cellOf(cells, "number").slice(0, 60);
    const theirs = cellOf(cells, "theirNumber").slice(0, 60);
    return {
      ...{ line, number: number || theirs, theirNumber: theirs || null },
      state: cellOf(cells, "state").slice(0, 120) || null,
      ...{ cash: cash[index] ?? null, fee: fee[index] ?? null },
      day: dayOf(cellOf(cells, "day")),
    };
  });
  return { lines, problems };
}

/** عمود كله أقل من أصغر مبلغ عندنا كُتب بالآلاف: «25» تعني 25 ألفاً */
const isInThousands = (amounts: readonly (number | null)[]): boolean => {
  const written = amounts.filter((amount) => amount !== null && amount !== 0);
  return written.length > 0 && written.every((amount) => amount !== null && amount < LEAST_AMOUNT);
};

/** كلمات الحالة الشائعة عند شركات بلا نظام مربوط. غيرها يحدد موظف معناه مرة */
const WORDS: readonly (readonly [RegExp, CarrierMeaning])[] = [
  [/جزئي|قسم|partial/, "partial"],
  [/قيد|جاري|عند المندوب|out for/, "out"],
  [/لم |غير |فشل|تعذر|رفض|مرفوض|لا يرد/, "failed"],
  [/مؤجل|موجل|تاجيل|postpon/, "postponed"],
  [/ضائع|ضايع|ضاعت|تالف|مفقود|lost/, "lost"],
  [/راجع|مرتجع|ارجاع|رجعت|اعادت|return/, "returned"],
  [/واصل|سلمت|مسلم|تسليم|deliver/, "delivered"],
];
export function meaningOfWord(word: string): CarrierMeaning | null {
  const plain = simplify(word)
    .replace(/[\u064b-\u0652]/g, "")
    .toLowerCase();
  return WORDS.find(([pattern]) => pattern.test(plain))?.[1] ?? null;
}
