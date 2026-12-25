/** ملف PDF للطباعة. الشكل في document.typ، وهنا البيانات فقط */
import { fileURLToPath } from "node:url";
import { formatNumber, isoDayOf, TIME_ZONE } from "@dahab/shared";
import { NodeCompiler } from "@myriaddreamin/typst-ts-node-compiler";
import { type Cell, type ExportDocument, type Sheet, withDirection } from "./document.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const fonts = fileURLToPath(
  new URL(".", import.meta.resolve("@expo-google-fonts/ibm-plex-sans-arabic")),
);
/** أكثر من هذا لا تتسع له الورقة الطولية */
const PORTRAIT_COLUMNS = 5;

const clock = new Intl.DateTimeFormat("en-GB", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

function textOf(value: Cell, kind: Sheet["columns"][number]["kind"]): string {
  if (value === null) return "";
  if (typeof value === "number") return formatNumber(value);
  if (kind !== "moment") return withDirection(value);
  const moment = new Date(value);
  return `${isoDayOf(moment)} ${clock.format(moment)}`;
}

function printed({ title, columns, rows, totals }: Sheet) {
  const shown = columns.flatMap((column, i) => (column.excelOnly ? [] : [{ ...column, i }]));
  const line = (row: Cell[]) => shown.map(({ i, kind }) => textOf(row[i] ?? null, kind));
  return {
    title,
    widths: shown.map(({ width }) => width),
    ltr: shown.map(({ kind }) => kind !== "text"),
    head: shown.map(({ label }) => label),
    rows: rows.map(line),
    totals: totals && line(totals),
  };
}

export function toPdf({ title, about, sheets }: ExportDocument): Buffer {
  const pages = sheets.map(printed);
  const data = {
    title,
    about,
    landscape: pages.some(({ head }) => head.length > PORTRAIT_COLUMNS),
    sheets: pages,
  };
  const compiler = NodeCompiler.create({
    workspace: here,
    fontArgs: [{ fontPaths: [`${fonts}400Regular`, `${fonts}700Bold`] }],
  });
  // تمر البيانات كنص JSON، فلا يُفهم شيء منها أمراً في القالب
  return compiler.pdf(
    { mainFilePath: `${here}document.typ`, inputs: { data: JSON.stringify(data) } },
    { pdfTags: false },
  );
}
