/**
 * الملف المنزّل قبل أن يصير Excel أو PDF: أوراق، ولكل ورقة أعمدة وصفوف.
 * كل قسم يصف أعمدته مرة واحدة، ومنها يخرج الشكلان.
 */
export type Cell = string | number | null;

/**
 * - text: كلام.
 * - code: رقم شحنة أو هاتف. نص يُقرأ من اليسار، ولا يضيع صفره الأول.
 * - number: عدد أو مبلغ يُجمع.
 * - moment: لحظة بصيغة ISO، وتُكتب بتوقيت بغداد.
 */
/** مبلغ مخفي عمّن يعدّه، مكان الرقم ومكان مجموعه */
export const UNTIL_COUNTED = "بعد تثبيت العدّ";

type Kind = "text" | "code" | "number" | "moment";

interface ColumnShape {
  label: string;
  kind: Kind;
  /** بالحروف تقريباً */
  width: number;
  /** في Excel فقط، لأن عرض الورقة المطبوعة محدود */
  excelOnly: boolean;
}

export interface Sheet {
  title: string;
  columns: ColumnShape[];
  rows: Cell[][];
  /** صف المجاميع، لكل عمود خانة */
  totals: Cell[] | null;
  /** بيان وقيمته، لا قائمة. تُطبع سطوراً قصيرة متجاورة بلا رأس */
  isFacts?: true;
}

/** ما يصل إلى الرسم. بيانات فقط، لأنه ينتقل إلى خيط آخر */
export interface ExportDocument {
  title: string;
  /** الفلاتر، ومن نزّله، ووقت البيانات */
  about: [label: string, value: string][];
  sheets: Sheet[];
}

export interface Column<Row> {
  label: string;
  value: (row: Row) => Cell;
  kind?: Kind;
  width?: number;
  excelOnly?: boolean;
  /** يُجمع في آخر القائمة */
  total?: boolean;
}

const WIDTHS: Record<Kind, number> = { text: 20, code: 15, number: 11, moment: 21 };

export function sheet<Row>(title: string, columns: readonly Column<Row>[], rows: Row[]): Sheet {
  const sumOf = ({ value }: Column<Row>) =>
    rows.reduce((sum, row) => {
      const cell = value(row);
      return sum + (typeof cell === "number" ? cell : 0);
    }, 0);
  // مجموع ما ظهر يكشف ما أُخفي، أو يُقرأ كأنه لا نقد
  const totalOf = (column: Column<Row>): Cell =>
    rows.some((row) => column.value(row) === UNTIL_COUNTED) ? UNTIL_COUNTED : sumOf(column);
  return {
    title,
    columns: columns.map(({ label, kind = "text", width = WIDTHS[kind], excelOnly = false }) => ({
      label,
      kind,
      width,
      excelOnly,
    })),
    rows: rows.map((row) => columns.map(({ value }) => value(row))),
    totals: columns.some(({ total }) => total)
      ? columns.map((column) => (column.total ? totalOf(column) : null))
      : null,
  };
}

/** سطر يُكتب باليد على الورقة، كالتوقيع. يُطبع في آخرها وحوله فراغ يسع القلم */
export const BLANK = "…………………………";

export type Fact = readonly [label: string, value: Cell];
/** ورقة من عمودين: البيان وقيمته. لملف شحنة أو تاجر، ولأرقام اليوم. ما لا قيمة له لا يُكتب */
export const facts = (title: string, rows: Fact[]): Sheet => ({
  ...sheet(
    title,
    [
      { label: "البيان", value: ([label]) => label, width: 28 },
      { label: "القيمة", value: ([, value]) => value, width: 50 },
    ],
    rows.filter(([, value]) => value !== null),
  ),
  isFacts: true,
});

/** علامة اتجاه مخفية قبل الهاتف المخفي جزئياً، وإلا انقلب طرفا 0770•••4567 في سطر عربي */
export const withDirection = (text: string) => (text.includes("•") ? `\u200e${text}` : text);
