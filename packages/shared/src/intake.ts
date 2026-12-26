/**
 * طلب من نظام لا نستطيع تغيير شكله: يرسله كما هو إلى رابط منا، ويقول صاحبه مرة أين كل حقل فيه.
 * بعدها يُقرأ كما يُقرأ سطر من ملف، بالقواعد نفسها.
 */
import {
  fieldNamed,
  looksInThousands,
  NEEDED_COLUMNS,
  readUploadRow,
  UPLOAD_LIMITS,
  type UploadColumns,
  type UploadField,
  type UploadRowReading,
} from "./shipment-upload.ts";

/** مسار الحقل في الطلب وقيمته، مثل ‎"billing.phone": "0770…"‎ */
export type SentOrder = Record<string, string>;
/** المسار من كتابة غيرنا، مثل constructor، فلا يُقرأ إلا ما وصل */
export const valueAt = (order: SentOrder, path: string | undefined): string | undefined =>
  path !== undefined && Object.hasOwn(order, path) ? order[path] : undefined;
/** أين حقلنا في طلباته */
export type OrderPaths = Partial<Record<UploadField, string>>;

/** رقم الطلب لازم هنا: أنظمة كثيرة تعيد الإرسال، وبه وحده لا تتكرر الشحنة */
export const NEEDED_PATHS = [...NEEDED_COLUMNS, "reference"] as const satisfies UploadField[];

export const INTAKE_LIMITS = {
  /** يُحذف الطلب بعدها، ففيه هاتف زبون */
  days: 7,
  path: 120,
  paths: 200,
  deep: 6,
} as const;
/** ما داخل القائمة يُكتب معاً: ‎"items[].name": "قميص، بنطلون"‎ */
const LIST = "[]";
const BETWEEN = "، ";

/** القاعدة لا تحفظ محرفاً ناقصاً، والقص قد يترك نصف محرف */
const whole = (text: string, most: number): string =>
  text.replaceAll("\0", "").trim().slice(0, most).toWellFormed();

/** الطلب مهما كان شكله، صفاً واحداً من الحقول المملوءة */
export function flatOrder(sent: unknown): SentOrder {
  const order = new Map<string, string[]>();
  const add = (path: string, value: unknown, depth: number): void => {
    if (value === null || value === undefined || value === "" || path.length > INTAKE_LIMITS.path) {
      return;
    }
    if (typeof value !== "object") {
      const known = order.get(path);
      if (known) known.push(String(value));
      else if (order.size < INTAKE_LIMITS.paths) order.set(path, [String(value)]);
      return;
    }
    if (depth === INTAKE_LIMITS.deep) return;
    if (Array.isArray(value)) {
      for (const one of value.slice(0, INTAKE_LIMITS.paths)) add(`${path}${LIST}`, one, depth + 1);
      return;
    }
    for (const [key, one] of Object.entries(value)) {
      add(path === "" ? key : `${path}.${key}`, one, depth + 1);
    }
  };
  add("", sent, 0);
  return Object.fromEntries(
    [...order].map(([path, values]) => [
      whole(path, INTAKE_LIMITS.path),
      whole(values.join(BETWEEN), UPLOAD_LIMITS.cell),
    ]),
  );
}

/** رقم داخل النظام. ما يراه صاحبه وزبونه أولى منه إذا وُجد */
const isInner = (path: string): boolean => /\bid$/i.test(path);

/**
 * يسبق الحقل اسم ما هو داخله، مثل order.billing.phone. ما عرفناه باسمه الكامل أولى مما عرفناه
 * بآخره، فلا يصير اسم المتجر اسم الزبون إذا كان للزبون حقله.
 */
export function guessPaths(paths: readonly string[]): OrderPaths {
  const found = paths
    .filter((path) => !path.includes(LIST))
    .flatMap((path) => {
      const words = path.split(".");
      for (let from = 0; from < words.length; from++) {
        const field = fieldNamed(words.slice(from).join(" "));
        if (field) return [{ field, path, from, words: words.length - from }];
      }
      return [];
    })
    .sort(
      (one, other) =>
        one.from - other.from ||
        other.words - one.words ||
        Number(isInner(one.path)) - Number(isInner(other.path)),
    );
  const goods = paths.find((path) => /\[\]\.(name|title|product_name)$/i.test(path));
  const guessed: OrderPaths = goods ? { description: goods } : {};
  for (const { field, path } of found.reverse()) guessed[field] = path;
  return guessed;
}

const asRow = (order: SentOrder, paths: OrderPaths) => {
  const fields = Object.keys(paths) as UploadField[];
  return {
    cells: fields.map((field) => valueAt(order, paths[field]) ?? ""),
    columns: Object.fromEntries(fields.map((field, i) => [field, i])) as UploadColumns,
  };
};

export function readOrder(
  order: SentOrder,
  paths: OrderPaths,
  inThousands: boolean,
): UploadRowReading {
  const { cells, columns } = asRow(order, paths);
  if (!valueAt(order, paths.reference)) return { shipment: null, problem: "رقم الطلب فارغ" };
  return readUploadRow(cells, columns, inThousands);
}

/** كل ما وصل من مبالغ أقل من ألف، فنسأله هل يكتبها بالألف */
export function ordersInThousands(orders: readonly SentOrder[], { amount }: OrderPaths): boolean {
  if (amount === undefined) return false;
  const rows = orders.map((order, line) => ({ line, cells: [valueAt(order, amount) ?? ""] }));
  return looksInThousands(rows, { amount: 0 });
}
