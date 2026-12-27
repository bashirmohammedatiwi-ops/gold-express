/**
 * ملفات نقل فرع من النظام القديم: أعمدة كل قالب، وكيف تُقرأ خانته. القوالب منا، فالعمود
 * يُعرف باسمه كما كتبناه. وما لا يُقرأ بوضوح يُرفض سطره بسببه، ولا نخمّن رقماً.
 */
import { z } from "zod";
import { simplify } from "./arabic-text.ts";
import { optionalText, phoneSchema, text } from "./contracts/fields.ts";
import { normalizeCode } from "./parcel-code.ts";
import {
  type Columns,
  column,
  money,
  positive,
  problem,
  province,
  readTable,
  type TableRow,
  templateOf,
} from "./table-columns.ts";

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

/** لورقة القالب الفارغ ومثاله */
export const openingTemplate = (kind: OpeningFileKind) => ({
  note: FILES[kind].note,
  ...templateOf(FILES[kind].columns),
});

/** هاتف الزبون في ملف الشحنات. يُخفى عمن لم يرفع الملف */
export const OPENING_PHONE_COLUMN = Object.keys(FILES.shipments.columns).indexOf("phone");

export const OPENING_LIMITS = { bytes: 5 * 1024 * 1024, rows: 10_000 } as const;

export type OpeningRow<K extends OpeningFileKind = OpeningFileKind> = TableRow<OpeningFields[K]>;

/** يقرأ الملف كله. يرجع اسم أول عمود ناقص إذا لم يكن على القالب */
export const readOpeningFile = <K extends OpeningFileKind>(
  kind: K,
  lines: readonly string[][],
): { missing: string } | { rows: OpeningRow<K>[] } =>
  readTable<OpeningFields[K]>(FILES[kind].columns, lines);
