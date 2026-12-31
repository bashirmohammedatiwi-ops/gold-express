/** ملف PDF للطباعة. الشكل في document.typ، وهنا البيانات فقط */
import { formatDateTime, formatNumber, LOCALE, TIME_ZONE } from "@dahab/shared";
import { BLANK, type Cell, type ExportDocument, type Sheet, withDirection } from "./document.ts";
import { compileTypst } from "./typst.ts";

/** أكثر من هذا لا تتسع له الورقة الطولية */
const PORTRAIT_COLUMNS = 5;
/** مجموع عروض الأعمدة الذي يضيق بعده عمود الهاتف عن رقمه، في الطولية ثم العرضية */
const ROOM = [120, 175] as const;

/** «27 كانون الأول 11:09 ص». السنة تُكتب إذا لم تكن سنة الورقة، وهي في رأسها */
const thisYear = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  day: "numeric",
  month: "long",
  hour: "numeric",
  minute: "2-digit",
});
const yearOf = new Intl.DateTimeFormat("en", { timeZone: TIME_ZONE, year: "numeric" });

function momentText(iso: string): string {
  const moment = new Date(iso);
  const isThisYear = yearOf.format(moment) === yearOf.format(new Date());
  const text = isThisYear ? thisYear.format(moment) : formatDateTime(iso);
  // «ص» لا تنزل وحدها إلى سطر ثانٍ
  return text.replace(/\s(?=[صم]$)/, "\u00a0");
}

function textOf(value: Cell, kind: Sheet["columns"][number]["kind"]): string {
  if (value === null) return "";
  if (typeof value === "number") return formatNumber(value);
  return kind === "moment" ? momentText(value) : withDirection(value);
}

/** الهاتف والرقم يُقرآن من اليسار ولو كانا في خانة كلام */
const readsLeft = (value: string) => /^[\d\s,.•+-]+$/.test(value.replace("\u200e", ""));

function printed({ title, columns, rows, totals, isFacts }: Sheet) {
  if (isFacts) {
    const known = rows
      .filter(([, value]) => value !== BLANK)
      .map(([label, value]) => {
        const text = textOf(value ?? null, "text");
        return { label, text, ltr: readsLeft(text) };
      });
    return { title, facts: known, head: [] };
  }
  // عمود فارغ في كل السطور يأخذ من عرض غيره ولا يقول شيئاً
  const isEmpty = (i: number) => rows.length > 0 && rows.every((row) => (row[i] ?? "") === "");
  const shown = columns.flatMap((column, i) =>
    column.excelOnly || isEmpty(i) ? [] : [{ ...column, i }],
  );
  const isTight =
    shown.reduce((sum, { width }) => sum + width, 0) >
    ROOM[shown.length > PORTRAIT_COLUMNS ? 1 : 0];
  const line = (row: Cell[]) => shown.map(({ i, kind }) => textOf(row[i] ?? null, kind));
  return {
    title,
    // الهاتف والمبلغ لا يُقسمان إلى سطرين، فإذا ضاقت الورقة أخذا عرضهما قبل الكلام
    widths: shown.map(({ width, kind }) =>
      isTight && (kind === "code" || kind === "number") ? null : width,
    ),
    facts: null,
    ltr: shown.map(({ kind }) => kind === "code" || kind === "number"),
    head: shown.map(({ label }) => label),
    rows: rows.map(line),
    // مجموع صفر فوق «لا شيء هنا» يُقرأ كأن أحداً عدّ
    totals: totals && rows.length > 0 ? line(totals) : null,
  };
}

export function toPdf({ title, about, sheets }: ExportDocument): Buffer {
  const pages = sheets.map(printed);
  return compileTypst(new URL("./document.typ", import.meta.url), {
    title,
    about,
    landscape: pages.some(({ head }) => head.length > PORTRAIT_COLUMNS),
    sheets: pages,
    signatures: sheets.flatMap(({ rows }) =>
      rows.flatMap(([label, value]) => (value === BLANK ? [label] : [])),
    ),
  });
}
