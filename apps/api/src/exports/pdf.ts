/** ملف PDF للطباعة. الشكل في document.typ، وهنا البيانات فقط */
import { formatDateTime, formatNumber, LOCALE, TIME_ZONE } from "@dahab/shared";
import { BLANK, type Cell, type ExportDocument, type Sheet, withDirection } from "./document.ts";
import { compileTypst } from "./typst.ts";

/** أكثر من هذا لا تتسع له الورقة الطولية */
const PORTRAIT_COLUMNS = 5;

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
  const shown = columns.flatMap((column, i) => (column.excelOnly ? [] : [{ ...column, i }]));
  const line = (row: Cell[]) => shown.map(({ i, kind }) => textOf(row[i] ?? null, kind));
  return {
    title,
    widths: shown.map(({ width }) => width),
    facts: null,
    ltr: shown.map(({ kind }) => kind === "code" || kind === "number"),
    head: shown.map(({ label }) => label),
    rows: rows.map(line),
    totals: totals && line(totals),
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
