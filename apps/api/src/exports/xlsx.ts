/** ملف Excel: من اليمين، وعناوينه ثابتة، وأرقامه وتواريخه تُحسب وتُرتب */
import writeXlsxFile, { type CellObject, type Row } from "write-excel-file/node";
import { type Cell, type ExportDocument, type Sheet, withDirection } from "./document.ts";

const BAGHDAD_OFFSET = 3 * 3_600_000;
const HEADER = { fontWeight: "bold", backgroundColor: "#16458d", textColor: "#ffffff" } as const;

function cellOf(value: Cell, kind: Sheet["columns"][number]["kind"]): CellObject | null {
  if (value === null) return null;
  if (typeof value === "number") return { value, type: Number, format: "#,##0" };
  if (kind === "moment") {
    // تاريخ Excel بلا منطقة زمنية، فنكتب ساعة بغداد نفسها
    const local = new Date(new Date(value).getTime() + BAGHDAD_OFFSET);
    return { value: local, type: Date, format: "yyyy-mm-dd hh:mm" };
  }
  // النوع String يمنع Excel من تنفيذ نص يبدأ بعلامة =
  return { value: withDirection(value), type: String };
}

/** Excel لا يقبل اسم ورقة أطول من هذا، ولا هذه العلامات فيه، ولا اسماً مكرراً */
const LONGEST_NAME = 31;
/** اسم الورقة أحياناً اسم تاجر كما كتبه من سجّله، فلا يمنع تنزيل الملف */
function namesFor(titles: readonly string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    const clean =
      title
        .replace(/[[\]:*?/\\]/g, " ")
        .replace(/^'+|'+$/g, "")
        .trim() || "ورقة";
    let name = clean.slice(0, LONGEST_NAME);
    for (let order = 2; used.has(name.toLowerCase()); order++) {
      const mark = ` ${order}`;
      name = clean.slice(0, LONGEST_NAME - mark.length) + mark;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

const sheetOf = ({ columns, rows }: Sheet, sheet: string) => ({
  sheet,
  data: [
    columns.map(({ label }) => ({ value: label, ...HEADER })),
    ...rows.map((row) => row.map((value, i) => cellOf(value, columns[i]?.kind ?? "text"))),
  ] satisfies Row[],
  columns: columns.map(({ width }) => ({ width })),
  rightToLeft: true,
  stickyRowsCount: 1,
});

const ABOUT = "عن الملف";
/** بيانات القائمة في ورقة نظيفة تُفرز وتُفلتر، ومن نزّلها وفلاترها في الورقة الأخيرة */
export function toXlsx({ title, about, sheets }: ExportDocument): Promise<Buffer> {
  const totals = sheets.flatMap(({ columns, totals }) =>
    (totals ?? []).flatMap((value, i) =>
      value === null ? [] : [[`مجموع ${columns[i]?.label}`, value] as const],
    ),
  );
  const cover: Row[] = [["الملف", title] as const, ...about, ...totals].map(([label, value]) => [
    { value: label, fontWeight: "bold" },
    cellOf(value, "text"),
  ]);
  const [, ...names] = namesFor([ABOUT, ...sheets.map((sheet) => sheet.title)]);
  return writeXlsxFile([
    ...sheets.map((sheet, i) => sheetOf(sheet, names[i] ?? "")),
    {
      sheet: ABOUT,
      data: cover,
      columns: [{ width: 24 }, { width: 60 }],
      rightToLeft: true,
    },
  ]).toBuffer();
}
