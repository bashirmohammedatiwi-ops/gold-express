/**
 * ملف شحنات رفعه التاجر: أي عمود لأي حقل، وما في كل سطر. لكل متجر أسماء أعمدته، فنعرف الشائع
 * منها، وما لم نعرفه يختاره هو. وما فيه شك يعود سبباً يقرؤه، لا رقماً نخمنه
 */
import { z } from "zod";
import { simplify } from "./arabic-text.ts";
import { shipmentCreateBody } from "./contracts/shipments.ts";
import { writtenAmount } from "./customer-message.ts";
import type { Governorate } from "./governorates.ts";
import { amountProblem, LEAST_AMOUNT, valueProblem } from "./merchant-shipment.ts";
import { governorateNamed } from "./written-place.ts";

/** الحقل: اسمه عندنا، وما تسميه به المتاجر. أول الأسماء ما نكتبه في نموذج الملف */
const FIELDS = {
  phone: {
    label: "هاتف الزبون",
    names: ["الهاتف", "رقم الهاتف", "هاتف المستلم", "الموبايل", "رقم الموبايل", "رقم الزبون"],
    foreign: ["phone", "mobile", "customer phone", "shipping phone", "billing phone", "phone 1"],
  },
  name: {
    label: "اسم الزبون",
    names: ["الاسم", "الزبون", "المستلم", "اسم المستلم", "اسم العميل", "العميل"],
    foreign: ["name", "customer", "customer name", "shipping name", "recipient", "full name"],
  },
  province: {
    label: "المحافظة",
    names: ["المدينة", "محافظة الزبون"],
    foreign: ["province", "city", "governorate", "state", "shipping city", "shipping province"],
  },
  area: {
    label: "المنطقة",
    names: ["الحي", "القضاء", "الناحية"],
    foreign: ["area", "district", "region", "neighborhood"],
  },
  address: {
    label: "العنوان",
    names: ["عنوان الزبون", "العنوان الكامل", "عنوان المستلم", "تفاصيل العنوان", "نقطة دالة"],
    foreign: [
      "address",
      "shipping address",
      "address 1",
      "shipping address1",
      "address1",
      "street",
    ],
  },
  amount: {
    label: "المبلغ",
    names: ["المبلغ الكلي", "مبلغ الطلب", "السعر", "السعر الكلي", "المجموع", "المبلغ مع التوصيل"],
    foreign: [
      "amount",
      "total",
      "cod",
      "cod amount",
      "price",
      "order total",
      "grand total",
      "total price",
    ],
  },
  reference: {
    label: "رقم الطلب",
    names: ["رقم الوصل", "الوصل", "رقم الفاتورة", "رقم الطلبية"],
    foreign: ["order", "order number", "order id", "reference", "invoice", "order no"],
  },
  phone2: {
    label: "هاتف ثانٍ",
    names: ["الهاتف الثاني", "هاتف 2", "رقم الهاتف 2", "الهاتف 2", "رقم بديل", "هاتف بديل"],
    foreign: ["phone 2", "phone2", "second phone", "alternative phone"],
  },
  value: {
    label: "قيمة البضاعة",
    names: ["القيمة", "القيمة المعلنة"],
    foreign: ["value", "declared value"],
  },
  pieces: {
    label: "عدد القطع",
    names: ["العدد", "الكمية", "القطع"],
    foreign: ["pieces", "quantity", "qty", "items count"],
  },
  description: {
    label: "البضاعة",
    names: ["نوع البضاعة", "المنتج", "المنتجات", "المحتوى", "الوصف"],
    foreign: ["description", "product", "products", "items", "item"],
  },
  notes: {
    label: "ملاحظة للمندوب",
    names: ["ملاحظات", "الملاحظات", "ملاحظة"],
    foreign: ["notes", "note", "comment", "comments"],
  },
} as const satisfies Record<string, { label: string; names: string[]; foreign: string[] }>;

export type UploadField = keyof typeof FIELDS;
export const UPLOAD_FIELD_CODES = Object.keys(FIELDS) as [UploadField, ...UploadField[]];
export const UPLOAD_FIELDS = Object.fromEntries(
  UPLOAD_FIELD_CODES.map((field) => [field, FIELDS[field].label]),
) as Record<UploadField, string>;
/** بغيرها لا تُنشأ شحنة واحدة من الملف */
export const NEEDED_COLUMNS = ["phone", "address", "amount"] as const satisfies UploadField[];

/** رقم العمود من الصفر */
export type UploadColumns = Partial<Record<UploadField, number>>;
/** ما كُتب على الشاشة بدل ما في الملف. الملف نفسه لا يتغير */
export type UploadFixes = Partial<Record<UploadField, string>>;

export const UPLOAD_LIMITS = {
  bytes: 2 * 1024 * 1024,
  rows: 1000,
  columns: 60,
  /** أطول من أي حقل في الشحنة */
  cell: 500,
  /** بعدها يُحذف الملف، ففيه هواتف زبائن */
  days: 7,
} as const;

const keyOf = (header: string): string =>
  simplify(header)
    .toLowerCase()
    .replace(/\(.*?\)|[:*_\-./#]/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/(^| )ال/g, "$1");

const BY_NAME = new Map<string, UploadField>(
  UPLOAD_FIELD_CODES.flatMap((field) => {
    const { label, names, foreign } = FIELDS[field];
    return [label, ...names, ...foreign].map((name) => [keyOf(name), field] as const);
  }),
);

export const fieldNamed = (name: string): UploadField | undefined => BY_NAME.get(keyOf(name));

/** أول عمود يحمل اسم الحقل هو له */
function columnsOf(headers: readonly string[]): UploadColumns {
  const columns: UploadColumns = {};
  for (const [index, header] of headers.entries()) {
    const field = fieldNamed(header);
    if (field) columns[field] ??= index;
  }
  return columns;
}

/** قد يسبق العناوين اسم المتجر أو التاريخ */
const HEADER_WITHIN = 10;
/** كلمة واحدة تعرفها صدفة، واثنتان لا */
const ENOUGH_HEADERS = 2;

export interface UploadTable {
  headers: string[];
  columns: UploadColumns;
  /** line: رقم السطر كما يراه في ملفه */
  rows: { line: number; cells: string[] }[];
}

/** العناوين وما بعدها. ملف بلا عناوين تُسمى أعمدته بأول ما فيها */
export function readTable(lines: readonly string[][]): UploadTable {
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

const sent = shipmentCreateBody.shape;
const rowSchema = z.object({
  recipientPhone: sent.recipientPhone,
  recipientName: sent.recipientName,
  address: sent.address,
  codAmount: sent.codAmount,
  reference: sent.reference,
  recipientPhone2: sent.recipientPhone2,
  declaredValue: sent.declaredValue,
  pieces: sent.pieces,
  description: sent.description,
  notes: sent.notes,
});
const FIELD_OF: Record<keyof typeof rowSchema.shape, UploadField> = {
  recipientPhone: "phone",
  recipientName: "name",
  address: "address",
  codAmount: "amount",
  reference: "reference",
  recipientPhone2: "phone2",
  declaredValue: "value",
  pieces: "pieces",
  description: "description",
  notes: "notes",
};

export type UploadedShipment = z.output<typeof rowSchema> & {
  governorate: Governorate;
  /** المنطقة كما كتبها */
  area: string | null;
};
export type UploadRowReading =
  { shipment: UploadedShipment; problem: null } | { shipment: null; problem: string };

const CURRENCY = /د\.?\s*ع\.?|دينار(?: عراقي)?|iqd/gi;
/** null إذا لم يُقرأ رقماً واحداً واضحاً */
function amountIn(cell: string, inThousands: boolean): number | null {
  const amount = writtenAmount(simplify(cell).replace(CURRENCY, "").trim());
  if (Number.isNaN(amount)) return null;
  return inThousands && amount < LEAST_AMOUNT ? Math.round(amount * 1000) : amount;
}

/** المحافظة من عمودها، أو من أول العنوان: «بغداد - الكرادة» */
const provinceIn = (province: string, address: string): Governorate | null =>
  governorateNamed(province || (address.split(/[\n،,|/-]/)[0] ?? ""));

class Refusal extends Error {}

/** يقرأ خانة الحقل نصاً. الفارغة وما لا عمود له سواء */
type CellOf = (field: UploadField) => string;

function writtenIn(cell: string, field: UploadField, inThousands: boolean): number | null {
  if (cell === "") return null;
  const amount = amountIn(cell, inThousands);
  if (amount === null) throw new Refusal(`${UPLOAD_FIELDS[field]}: لم نفهم «${cell}»`);
  return amount;
}

function shipmentIn(cell: CellOf, inThousands: boolean): UploadedShipment {
  if (cell("phone") === "") throw new Refusal("هاتف الزبون فارغ");
  const codAmount = writtenIn(cell("amount"), "amount", inThousands);
  if (codAmount === null) throw new Refusal("المبلغ فارغ. اكتب 0 إذا كانت مدفوعة");
  const governorate = provinceIn(cell("province"), cell("address"));
  if (!governorate) {
    const written = cell("province");
    throw new Refusal(written ? `لا نعرف محافظة باسم «${written}»` : "المحافظة فارغة");
  }
  const row = rowSchema.safeParse({
    codAmount,
    declaredValue: writtenIn(cell("value"), "value", inThousands),
    recipientPhone: cell("phone"),
    recipientName: cell("name"),
    address: cell("address") || cell("area"),
    reference: cell("reference"),
    recipientPhone2: cell("phone2") || null,
    pieces: cell("pieces") === "" ? 1 : Number(simplify(cell("pieces"))),
    description: cell("description"),
    notes: cell("notes"),
  });
  if (!row.success) {
    const [issue] = row.error.issues;
    const field = FIELD_OF[issue?.path[0] as keyof typeof FIELD_OF];
    throw new Refusal(`${UPLOAD_FIELDS[field]}: ${issue?.message}`);
  }
  const wrong = amountProblem(codAmount) ?? valueProblem(codAmount, row.data.declaredValue);
  if (wrong) throw new Refusal(wrong);
  return { ...row.data, governorate, area: cell("area") || null };
}

/** ما يُقرأ من السطر لهذا الحقل: التصحيح أولاً، ثم خانته في الملف */
export const uploadCell = (
  cells: readonly string[],
  columns: UploadColumns,
  fixes: UploadFixes | null,
  field: UploadField,
): string => fixes?.[field] ?? cells[columns[field] ?? -1] ?? "";

export function readUploadRow(
  cells: readonly string[],
  columns: UploadColumns,
  inThousands: boolean,
  fixes: UploadFixes | null = null,
): UploadRowReading {
  const cell: CellOf = (field) => uploadCell(cells, columns, fixes, field);
  try {
    return { shipment: shipmentIn(cell, inThousands), problem: null };
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return { shipment: null, problem: error.message };
  }
}

/** كتب «45» وقصد 45 ألفاً في الملف كله، فنسأله مرة لا عند كل سطر */
export function looksInThousands(rows: UploadTable["rows"], { amount }: UploadColumns): boolean {
  if (amount === undefined) return false;
  const written = rows
    .map(({ cells }) => amountIn(cells[amount] ?? "", false))
    .filter((value) => value !== null && value > 0);
  return written.length > 0 && written.every((value) => value !== null && value < LEAST_AMOUNT);
}
