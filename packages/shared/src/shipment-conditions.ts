/** فلاتر الشحنات بكلام يُقرأ: «راجعة إلى التاجر، بلا حركة منذ 3 أيام». في الشاشة وفي رأس الملف المنزّل */
import { NO_ONE, type ShipmentFilters } from "./contracts/shipments.ts";
import { counted } from "./counting.ts";
import { agoOf, dayOfText } from "./day-text.ts";
import { formatDate, formatNumber } from "./format.ts";
import { GOVERNORATES } from "./governorates.ts";
import { ENTRY_SOURCE_LABELS, FAILURE_REASONS, STATUS_LABELS } from "./shipment.ts";
import { MONEY_FILTERS } from "./shipment-money.ts";
import { OUTCOMES } from "./shipment-outcomes.ts";
import { WORK_STAGES, type WorkStage } from "./work-stages.ts";

export type ShipmentFilter = keyof ShipmentFilters;
/** الفلتر رقم شيء له اسم، ومن يعرض الجملة يعرف اسمه */
export type NamedThing =
  | "branch"
  | "region"
  | "station"
  | "merchant"
  | "store"
  | "courier"
  | "lastCourier"
  | "staff"
  | "reason";

interface Condition {
  label: string;
  /** القيمة وحدها، لرأس الملف */
  text: (value: string) => string;
  /** جملتها، ومعها القيمة كما كتبتها text */
  say: (text: string) => string;
  names?: NamedThing;
  /** جملتها حين يُطلب ما ليس له هذا الشيء */
  none?: string;
}

const same = (text: string) => text;
const from =
  (labels: Record<string, string>) =>
  (value: string): string =>
    labels[value] ?? value;
const flag = (label: string, sentence: string): Condition => ({
  label,
  text: () => "نعم",
  say: () => sentence,
});
const thing = (label: string, names: NamedThing, say: (name: string) => string): Condition => ({
  label,
  text: same,
  say,
  names,
});
const day = (label: string, say: (text: string) => string): Condition => ({
  label,
  text: (value) => formatDate(dayOfText(value)),
  say,
});
const dinars = (label: string, say: (text: string) => string): Condition => ({
  label,
  text: (value) => formatNumber(Number(value)),
  say,
});

/** رقم مستند. اسمه رقمه */
const numbered = (label: string, say: (number: string) => string): Condition => ({
  label,
  text: same,
  say,
});

/** أسماء أكثر الفروع تبدأ بكلمة فرع */
const branch = (name: string) => (/(^|\s|ال)فرع/.test(name) ? name : `فرع ${name}`);

export const regionNamed = (name = "") => (/^إقليم/.test(name) ? name : `إقليم ${name}`);

export const SHIPMENT_CONDITIONS: Record<ShipmentFilter, Condition> = {
  q: { label: "بحث", text: same, say: (text) => `فيها «${text}»` },
  status: { label: "الحالة", text: from(STATUS_LABELS), say: (text) => `حالتها «${text}»` },
  open: flag("لم تنته بعد", "لم تنته بعد"),
  direction: {
    label: "الاتجاه",
    text: from({ return: "راجعة", forward: "للزبون" }),
    say: (text) => (text === "راجعة" ? "راجعة إلى التاجر" : "ذاهبة إلى الزبون"),
  },
  atBranchId: thing("موجودة في فرع", "branch", (name) => `موجودة في ${branch(name)}`),
  fromBranchId: thing("خرجت من فرع", "branch", (name) => `من ${branch(name)}`),
  toBranchId: thing("وجهتها فرع", "branch", (name) => `إلى ${branch(name)}`),
  passedBranchId: thing(
    "دخلت مخزن فرع",
    "branch",
    (name) => `دخلت مخزن ${branch(name)} ولو خرجت منه`,
  ),
  branchId: thing("من فرع أو إليه", "branch", (name) => `من ${branch(name)} أو إليه`),
  regionId: thing("الإقليم", "region", (name) => `في ${regionNamed(name)}`),
  stationId: thing("المحطة", "station", (name) => `في محطة ${name}`),
  governorate: {
    label: "محافظة الزبون",
    text: from(GOVERNORATES),
    say: (text) => `زبونها في ${text}`,
  },
  needsArea: flag("بلا منطقة", "بلا منطقة"),
  unprinted: flag("بلا ملصق", "عند تاجرها بلا ملصق"),
  merchantId: thing("التاجر", "merchant", (name) => `للتاجر ${name}`),
  courierId: {
    ...thing("بعهدة المندوب", "courier", (name) => `بعهدة ${name}`),
    none: "ليست مع أحد",
  },
  late: flag("متأخرة", "متأخرة"),
  idleDays: {
    label: "بلا حركة منذ",
    text: (value) => counted(Number(value), "day", "object"),
    say: (text) => `بلا حركة منذ ${text}`,
  },
  idleHours: {
    label: "في المخزن منذ أكثر من",
    text: (value) => counted(Number(value), "hour", "object"),
    say: (text) => `في المخزن منذ أكثر من ${text}`,
  },
  withCourierHours: {
    label: "مع المندوب منذ أكثر من",
    text: (value) => counted(Number(value), "hour", "object"),
    say: (text) => `مع المندوب منذ أكثر من ${text}`,
  },
  postponed: {
    label: "مؤجلة إلى",
    text: from({ past: "موعد فات", today: "اليوم", later: "ما بعد اليوم" }),
    say: (text) => `مؤجلة إلى ${text}`,
  },
  mine: flag("أدخلتها أنا", "أدخلتها بيدك"),
  createdFrom: day("أُضيفت من", (text) => `أُضيفت من ${text}`),
  createdTo: day("أُضيفت إلى", (text) => `أُضيفت حتى ${text}`),
  deliveredFrom: day("سُلّمت من", (text) => `سُلّمت من ${text}`),
  deliveredTo: day("سُلّمت إلى", (text) => `سُلّمت حتى ${text}`),
  storedFrom: day("دخلت المخزن من", (text) => `دخلت المخزن من ${text}`),
  storedTo: day("دخلت المخزن إلى", (text) => `دخلت المخزن حتى ${text}`),
  movedFrom: day("آخر حركة من", (text) => `آخر حركتها من ${text}`),
  movedTo: day("آخر حركة إلى", (text) => `آخر حركتها حتى ${text}`),
  offHours: flag("خارج الدوام", "سُلّمت خارج الدوام وتنتظر توضيحاً"),
  reason: {
    label: "سبب التعثر",
    text: from(FAILURE_REASONS),
    say: (text) => `سببها «${text}»`,
  },
  reasonId: thing("سبب التعثر", "reason", (name) => `سببها «${name}»`),
  minAttempts: {
    label: "أقل عدد محاولات",
    text: (value) => counted(Number(value), "time", "object"),
    say: (text) => `خرجت إلى الزبون ${text} فأكثر`,
  },
  minAmount: dinars("المبلغ من", (text) => `مبلغها ${text} فأكثر`),
  maxAmount: dinars("المبلغ إلى", (text) => `مبلغها ${text} فأقل`),
  money: { label: "أين مالها", text: from(MONEY_FILTERS), say: (text) => `مالها ${text}` },
  payoutId: numbered("دفعة التاجر رقم", (number) => `في دفعة التاجر ${number}`),
  closingId: numbered("استلام نقد المندوب رقم", (number) => `في استلام نقد المندوب ${number}`),
  tripId: numbered("الرحلة رقم", (number) => `حُمّلت في الرحلة ${number}`),
  outcome: { label: "ما صارت إليه", text: from(OUTCOMES), say: same },
  stage: {
    label: "المرحلة",
    text: (value) => WORK_STAGES[value as WorkStage]?.label ?? value,
    say: same,
  },
  endedFrom: day("سُلّمت أو رجعت من", (text) => `سُلّمت أو رجعت من ${text}`),
  endedTo: day("سُلّمت أو رجعت إلى", (text) => `سُلّمت أو رجعت حتى ${text}`),
  storeId: {
    ...thing("المتجر", "store", (name) => `من متجر ${name}`),
    none: "ليس لتاجرها متاجر",
  },
  fromRegionId: thing("خرجت من إقليم", "region", (name) => `خرجت من ${regionNamed(name)}`),
  touchesRegionId: thing("من إقليم أو إليه", "region", (name) => `من ${regionNamed(name)} أو إليه`),
  outFrom: day("خرجت للتوصيل من", (text) => `خرجت للتوصيل من ${text}`),
  outTo: day("خرجت للتوصيل إلى", (text) => `خرجت للتوصيل حتى ${text}`),
  lastCourierId: {
    ...thing("آخر من خرج بها", "lastCourier", (name) => `آخر من خرج بها ${name}`),
    none: "لم يخرج بها مندوب",
  },
  failedBy: thing("لم يسلّمها المندوب", "staff", (name) => `لم يقدر ${name} على تسليمها`),
  failedFrom: day("تعذّر تسليمها من", (text) => `تعذّر تسليمها من ${text}`),
  failedTo: day("تعذّر تسليمها إلى", (text) => `تعذّر تسليمها حتى ${text}`),
  calledBy: thing("اتصل بشأنها", "staff", (name) => `اتصل بشأنها ${name}`),
  calledFrom: day("الاتصال من", (text) => `فيها اتصال من ${text}`),
  calledTo: day("الاتصال إلى", (text) => `فيها اتصال حتى ${text}`),
  source: {
    label: "من أين دخلت",
    text: from(ENTRY_SOURCE_LABELS),
    say: (text) => `دخلت النظام: ${text}`,
  },
  enteredBy: {
    ...thing("أدخلها", "staff", (name) => `أدخلها ${name}`),
    none: "لم يدخلها موظف عندنا",
  },
  notStored: flag("لم تدخل المخزن بعد", "لم تدخل المخزن بعد"),
  sameAs: numbered("مكررة مع الشحنة", (number) => `مثل الشحنة ${number}: متجرها وزبونها ومحافظتها`),
};
export const SHIPMENT_FILTER_KEYS = Object.keys(SHIPMENT_CONDITIONS) as ShipmentFilter[];

export type FilterValues = Partial<Record<ShipmentFilter, string>>;
/** جملة واحدة، والفلاتر التي تُزال معها */
export interface Said {
  keys: ShipmentFilter[];
  text: string;
}

const RANGES = [
  ["createdFrom", "createdTo", "أُضيفت"],
  ["deliveredFrom", "deliveredTo", "سُلّمت"],
  ["storedFrom", "storedTo", "دخلت المخزن"],
  ["movedFrom", "movedTo", "آخر حركتها"],
  ["endedFrom", "endedTo", "سُلّمت أو رجعت"],
  ["outFrom", "outTo", "خرجت للتوصيل"],
  ["failedFrom", "failedTo", "تعذّر تسليمها"],
  ["calledFrom", "calledTo", "فيها اتصال"],
] as const;

/** «اليوم»، «آخر 7 أيام»، أو «من 1 كانون الثاني 2026 إلى 5 كانون الثاني 2026» */
function periodText(first: string, last: string): string {
  const ago = agoOf(first);
  if (first === last) {
    const known = ago === 0 ? "اليوم" : ago === 1 ? "أمس" : null;
    return known ?? `يوم ${formatDate(dayOfText(first))}`;
  }
  if (ago !== null && last === "today") return `آخر ${counted(ago + 1, "day", "object")}`;
  return `من ${formatDate(dayOfText(first))} إلى ${formatDate(dayOfText(last))}`;
}

/** الشروط المختارة جملة جملة. الطرفان من مدى واحد جملة واحدة */
export function saidConditions(
  values: FilterValues,
  nameOf: (thing: NamedThing, id: string) => string | undefined,
): Said[] {
  const said: Said[] = [];
  const done = new Set<ShipmentFilter>();
  const join = (keys: ShipmentFilter[], text: string) => {
    said.push({ keys, text });
    for (const key of keys) done.add(key);
  };
  for (const [first, last, verb] of RANGES) {
    const [start, end] = [values[first], values[last]];
    if (start && end) join([first, last], `${verb} ${periodText(start, end)}`);
  }
  const { minAmount, maxAmount } = values;
  if (minAmount && maxAmount) {
    const [least, most] = [minAmount, maxAmount].map((value) => formatNumber(Number(value)));
    join(["minAmount", "maxAmount"], `مبلغها بين ${least} و${most}`);
  }
  for (const key of SHIPMENT_FILTER_KEYS) {
    const value = values[key];
    if (!value || done.has(key)) continue;
    const { names, text, say, label, none } = SHIPMENT_CONDITIONS[key];
    if (none && value === NO_ONE) {
      said.push({ keys: [key], text: none });
      continue;
    }
    const name = names ? nameOf(names, value) : text(value);
    said.push({ keys: [key], text: name === undefined ? `${label}…` : say(name) });
  }
  return said;
}
