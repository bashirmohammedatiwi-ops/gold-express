/**
 * ملفات نقل فرع من النظام القديم: أعمدة كل قالب، وكيف تُقرأ خانته. القوالب منا، فالعمود
 * يُعرف باسمه كما كتبناه. وما لا يُقرأ بوضوح يُرفض سطره بسببه، ولا نخمّن رقماً.
 */
import { z } from "zod";
import { simplify } from "./arabic-text.ts";
import { amount, optionalText, phoneSchema, text } from "./contracts/fields.ts";
import { writtenAmount } from "./customer-message.ts";
import { normalizeCode } from "./parcel-code.ts";
import { governorateNamed } from "./written-place.ts";

/** خانة لا تُقرأ. سببها يقرؤه من رفع الملف */
const problem = (ctx: z.RefinementCtx, message: string): never => {
  ctx.addIssue({ code: "custom", message });
  return z.NEVER;
};

const moneyIn = (written: string): number =>
  written.startsWith("-")
    ? -writtenAmount(written.slice(1).trim())
    : writtenAmount(written.replace(/\s*د\.?\s*ع\.?$/, ""));
const money = z.string().transform((written, ctx) => {
  if (written === "") return problem(ctx, "فارغ");
  const value = moneyIn(simplify(written));
  return Number.isInteger(value) && Math.abs(value) <= 1_000_000_000
    ? value
    : problem(ctx, `لم نفهم «${written}»`);
});
const positive = money.pipe(amount);
const count = (least: number) =>
  z.string().transform((written, ctx) => {
    if (written === "") return least;
    const value = Number(simplify(written));
    return Number.isInteger(value) && value >= least && value <= 999
      ? value
      : problem(ctx, `لم نفهم «${written}»`);
  });
/** ‏2026-12-26، أو 26/12/2026 كما يكتبه الناس */
const day = z.string().transform((written, ctx) => {
  const latin = simplify(written).trim();
  const [, d = "", m = "", y = ""] = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(latin) ?? [];
  const iso = y ? `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}` : latin;
  return z.iso.date().safeParse(iso).success
    ? iso
    : problem(ctx, `اكتبه يوماً وشهراً وسنة، مثل 26/12/2026، لا «${written}»`);
});
const yes = z.string().transform((written, ctx) => {
  if (["", "لا"].includes(written)) return false;
  return written === "نعم" ? true : problem(ctx, "اكتب نعم أو لا");
});
const province = z
  .string()
  .transform((written, ctx) => governorateNamed(written) ?? problem(ctx, `لا نعرف «${written}»`));

/** أين الشحنة ليلة النقل */
export type OpeningPlace =
  | { at: "warehouse" }
  | { at: "courier" }
  | { at: "branch"; branch: string }
  | { at: "road"; branch: string };
const place = z.string().transform((written, ctx): OpeningPlace => {
  const plain = written.replace(/\s+/g, " ");
  if (plain === "المخزن") return { at: "warehouse" };
  if (plain === "المندوب") return { at: "courier" };
  const [, road, branch = ""] = /^(الطريق إلى|فرع) (.+)$/.exec(plain) ?? [];
  if (road) return { at: road === "فرع" ? "branch" : "road", branch };
  return problem(ctx, "اكتب: المخزن، أو المندوب، أو «فرع البصرة»، أو «الطريق إلى البصرة»");
});
const direction = z.string().transform((written, ctx): "forward" | "return" => {
  if (["", "توصيل"].includes(written)) return "forward";
  return written === "رجوع" ? "return" : problem(ctx, "اكتب توصيل أو رجوع");
});

const oldNumber = text(40).transform(normalizeCode);

/** العمود: اسمه في القالب، ومثاله، وكيف يُقرأ */
const column = <T extends z.ZodType<unknown, string | null>>(
  label: string,
  sample: string,
  reads: T,
) => ({
  label,
  sample,
  reads,
});
type Columns = Record<
  string,
  { label: string; sample: string; reads: z.ZodType<unknown, string | null> }
>;

const lineColumns = {
  merchant: column("رقم التاجر القديم", "1042", oldNumber),
  oldNumber: column(
    "رقم الشحنة القديم",
    "J-5512",
    z.string().transform((v) => normalizeCode(v).slice(0, 40) || null),
  ),
  reason: column("السبب إذا لم يكن عن شحنة", "", optionalText(120)),
  day: column("التاريخ", "26/12/2026", day),
  cash: column(
    "المبلغ",
    "50000",
    z
      .string()
      .transform((v) => v || "0")
      .pipe(positive),
  ),
  fee: column(
    "الأجرة",
    "5000",
    z
      .string()
      .transform((v) => v || "0")
      .pipe(positive),
  ),
  net: column("الصافي (سالب إذا كان عليه)", "45000", money),
} as const;

const FILES = {
  merchants: {
    label: "التجار والمتاجر",
    note: "سطر لكل متجر. التاجر الذي له أكثر من متجر يتكرر رقمه واسمه وهاتفه",
    columns: {
      oldNumber: column("رقم التاجر القديم", "1042", oldNumber),
      name: column("اسم التاجر", "متجر ليان", text(120, 2)),
      phone: column("هاتف المالك", "07801234567", phoneSchema),
      store: column("اسم المتجر", "", optionalText(120)),
      address: column("العنوان", "النجف، شارع الروان", optionalText(240)),
    },
  },
  staff: {
    label: "الموظفون والمندوبون",
    note: "الدور يختاره من يملك منحه بعد الرفع، ولا يُقرأ من الملف",
    columns: {
      name: column("الاسم", "علي حسن", text(120, 3)),
      phone: column("الهاتف", "07701234567", phoneSchema),
      job: column("العمل", "مندوب", text(60)),
    },
  },
  shipments: {
    label: "الشحنات المفتوحة",
    note: "كل شحنة لم تنتهِ بعد، في أي مكان هي. ما عند التاجر ولم نستلمه لا يُكتب",
    columns: {
      oldNumber: column("رقم الشحنة القديم", "J-5513", oldNumber),
      merchant: column("رقم التاجر القديم", "1042", oldNumber),
      store: column("اسم المتجر", "", optionalText(120)),
      phone: column("هاتف الزبون", "07701234567", phoneSchema),
      name: column("اسم الزبون", "أم حسين", optionalText(120)),
      province: column("المحافظة", "البصرة", province),
      area: column("المنطقة", "العشار", text(120)),
      address: column("العنوان", "قرب الجسر", text(400)),
      cash: column("المبلغ", "60000", positive),
      fee: column("الأجرة", "5000", positive),
      pieces: column("القطع", "1", count(1)),
      place: column("المكان", "المخزن", place),
      courier: column("اسم المندوب", "", optionalText(120)),
      direction: column("الاتجاه", "توصيل", direction),
      visits: column("الزيارات", "0", count(0)),
      returnFeeCharged: column("هل حُسبت أجرة الراجع", "لا", yes),
      createdOn: column("تاريخ الإنشاء", "20/12/2026", day),
    },
  },
  dues: {
    label: "ما للتاجر وما عليه",
    note: "سطر لكل شحنة سُلّمت ولم تُدفع. ما ليس عن شحنة، وكل ما على التاجر، يلزمه رقم ورقة وقّعها",
    columns: {
      ...lineColumns,
      paper: column("رقم الورقة الموقّعة", "", optionalText(60)),
    },
  },
  disputes: {
    label: "ما لم يوقّعه التاجر",
    note: "لا يدخل رصيده. يُقارن بسجل الإدارة، ويدخل بعد أن يوقّعه أو تقرره الإدارة",
    columns: lineColumns,
  },
} as const satisfies Record<string, { label: string; note: string; columns: Columns }>;

export type OpeningFileKind = keyof typeof FILES;
export const OPENING_FILE_KINDS = Object.keys(FILES) as [OpeningFileKind, ...OpeningFileKind[]];
/** لا موافقة قبلها. الباقي قد لا يوجد عند الفرع أصلاً */
export const OPENING_NEEDED_FILES: readonly OpeningFileKind[] = ["merchants", "shipments", "dues"];
export const OPENING_FILE_LABELS = Object.fromEntries(
  OPENING_FILE_KINDS.map((kind) => [kind, FILES[kind].label]),
) as Record<OpeningFileKind, string>;
export type OpeningFields = {
  [K in OpeningFileKind]: {
    [F in keyof (typeof FILES)[K]["columns"]]: (typeof FILES)[K]["columns"][F] extends {
      reads: infer T extends z.ZodType;
    }
      ? z.output<T>
      : never;
  };
};
export type OpeningDueFields = OpeningFields["disputes"] & { paper?: string | null };

const columnsOf = (kind: OpeningFileKind) => Object.entries<Columns[string]>(FILES[kind].columns);
/** لورقة القالب الفارغ ومثاله */
export const openingTemplate = (kind: OpeningFileKind) => ({
  note: FILES[kind].note,
  headers: columnsOf(kind).map(([, { label }]) => label),
  sample: columnsOf(kind).map(([, { sample }]) => sample),
});

/** هاتف الزبون في ملف الشحنات. يُخفى عمن لم يرفع الملف */
export const OPENING_PHONE_COLUMN = columnsOf("shipments").findIndex(
  ([field]) => field === "phone",
);

export const OPENING_LIMITS = { bytes: 5 * 1024 * 1024, rows: 10_000 } as const;

export interface OpeningRow<K extends OpeningFileKind = OpeningFileKind> {
  /** رقم السطر كما يراه في ملفه */
  line: number;
  cells: string[];
  fields: OpeningFields[K] | null;
  problem: string | null;
}

/** يقرأ الملف كله. يرجع اسم أول عمود ناقص إذا لم يكن على القالب */
export function readOpeningFile<K extends OpeningFileKind>(
  kind: K,
  lines: readonly string[][],
): { missing: string } | { rows: OpeningRow<K>[] } {
  const { headers } = openingTemplate(kind);
  const plain = lines.map((cells) => cells.map((cell) => cell.trim()));
  const at = plain.findIndex((cells) => headers.filter((h) => cells.includes(h)).length > 1);
  const written = plain[at] ?? [];
  const missing = headers.find((header) => !written.includes(header));
  if (missing) return { missing };
  const places = headers.map((header) => written.indexOf(header));
  const rows = plain.flatMap((cells, index) => {
    if (index <= at || cells.every((cell) => cell === "")) return [];
    const kept = places.map((column) => cells[column] ?? "");
    return { line: index + 1, cells: kept, ...readRow(kind, kept) };
  });
  return { rows };
}

function readRow<K extends OpeningFileKind>(
  kind: K,
  cells: readonly string[],
): Pick<OpeningRow<K>, "fields" | "problem"> {
  const fields: Record<string, unknown> = {};
  for (const [index, [field, { label, reads }]] of columnsOf(kind).entries()) {
    const read = reads.safeParse(cells[index] ?? "");
    if (!read.success)
      return { fields: null, problem: `${label}: ${read.error.issues[0]?.message}` };
    fields[field] = read.data;
  }
  return { fields: fields as OpeningFields[K], problem: null };
}
