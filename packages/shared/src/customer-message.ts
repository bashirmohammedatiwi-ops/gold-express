/**
 * يرتب رسالة الزبون في حقول الشحنة بقواعد ثابتة. ما فيه شك يبقى null ليكتبه المستخدم،
 * لأن حقلاً فارغاً يُرى، ومبلغاً خطأ يمر بصمت.
 */
import type { Area } from "./contracts/areas.ts";
import { GOVERNORATE_CODES, GOVERNORATES, type Governorate } from "./governorates.ts";
import { normalizeIraqiMobile, toLatinDigits } from "./phone.ts";

type KnownArea = Pick<Area, "id" | "governorate" | "name">;

export interface CustomerMessage {
  name: string | null;
  phone: string | null;
  phone2: string | null;
  governorate: Governorate | null;
  areaId: number | null;
  /** «قرب» أو «شارع» وما بعدها إلى نهاية السطر */
  landmark: string | null;
  codAmount: number | null;
}

/** كلمات كاملة، ولو سبقتها واو أو باء أو أل التعريف */
const words = (...list: string[]) =>
  new RegExp(`(?<!\\p{L})[وبل]?(?:ال)?(?:${list.join("|")})(?!\\p{L})`, "u");

/** بعد simplify: بلا همزات ولا تاء مربوطة */
const LANDMARK = words("قرب", "مقابل", "خلف", "شارع");
const NUMBERED_PLACE = words(
  ...["محله", "زقاق", "دار", "شارع", "بيت", "رقم", "عماره", "بنايه", "طابق", "شقه", "وصل", "قطاع"],
);
const DELIVERY = words("توصيل", "اجره", "اجرته");
/** الرقم المكتوب ليس ما يدفعه الزبون، أو يحتاج حساباً */
const NEEDS_THINKING = words(
  ...["خصم", "تخفيض", "عربون", "واصل", "واصله", "مدفوع", "مدفوعه", "دفعت", "باقي", "كود", "رمز"],
  ...["مليون", "ملايين", "نص", "نصف", "ربع", "دولار", "قطعه", "واحده", "وحده", "حبه"],
  ...["قطعتين", "عدد", "بدون", "بلا", "عدا", "ناقص"],
);
const NOT_A_NAME = words(
  ...["شارع", "حي", "قرب", "مقابل", "خلف", "جامع", "مدرسه", "محله", "زقاق", "دار", "بيت", "طابق"],
  ...["مجمع", "سوق", "سلام", "عليكم", "مرحبا", "اريد", "الف", "توصيل", "قياس", "لون", "مبلغ"],
  ...["سعر", "عنوان", "رقم", "هاتف", "موبايل", "منطقه", "محافظه", "عدد", "شكرا", "ممكن"],
);

const PHONE = /(?<!\d)(?:\+?964|00964|0)?[ -]?7\d(?:[ -]?\d){8}(?!\d)/;
const NUMBER = /(?<!\d)\d[\d.,]*(?:\s*(?:الف|الاف)(?!\p{L}))?/gu;
const DATE = /\d+\s*[/-]\s*\d+\s*[/-]\s*\d+/g;
const RANGE = /\d\s*(?:الف|الاف)?\s*(?:او|الى|لحد|-)\s*\d/;
const NAME_LABEL = /^(?:ال)?اسم(?: ?ال(?:زبون|مستلم))?\s*[:：]?\s+/;
const NAME = /^\p{Script=Arabic}+(?: \p{Script=Arabic}+){0,3}$/u;

/** يوحّد الكتابة ولا يغيّر الطول، فيبقى موضع كل كلمة كما في النص الأصلي */
const simplify = (text: string) =>
  toLatinDigits(text)
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/٫/g, ".")
    .replace(/٬/g, ",");

/** يقرأ «45,000» و«45.000» و«45 الف» و«35.5 الف»، ويرجع NaN إذا احتملت أكثر من معنى */
function amountOf(written: string): number {
  const inThousands = /الا?ف$/.test(written);
  const digits = written.replace(/\s*الا?ف$/, "").replace(/[.,]+$/, "");
  if (/^\d{1,3}([.,]\d{3})+$/.test(digits)) {
    return inThousands ? Number.NaN : Number(digits.replace(/[.,]/g, ""));
  }
  if (!/^\d+([.,]\d{1,2})?$/.test(digits)) return Number.NaN;
  return Number(digits.replace(",", ".")) * (inThousands ? 1000 : 1);
}

/** المبلغ إذا كان واحداً وواضحاً، وأقل من مليون، ومن مضاعفات 250 */
function amountIn(text: string): number | null {
  if (NEEDS_THINKING.test(text) || text.includes("$") || RANGE.test(text)) return null;
  const amounts = new Set<number>();
  for (const { 0: written, index } of text.matchAll(NUMBER)) {
    const before = text.slice(0, index).match(/(\p{L}+)[\s:]*$/u)?.[1] ?? "";
    const after = text.slice(index + written.length).match(/^\s*(\p{L}+)/u)?.[1] ?? "";
    if (DELIVERY.test(before) || DELIVERY.test(after)) return null;
    if (NUMBERED_PLACE.test(before)) continue;
    const value = amountOf(written);
    // رقم صغير بلا «ألف» قد يكون عدداً أو قياساً، فلا يُحسب مبلغاً
    if (value >= 10_000 || Number.isNaN(value) || /ف$/.test(written)) amounts.add(value);
  }
  const [amount] = amounts;
  if (amounts.size !== 1 || amount === undefined) return null;
  return amount >= 1000 && amount < 1_000_000 && amount % 250 === 0 ? amount : null;
}

/** كل ما يذكره نص مر على simplify من محافظات ومناطق */
function placesNamed(text: string, areas: readonly KnownArea[]) {
  const named = GOVERNORATE_CODES.filter((code) =>
    words(simplify(GOVERNORATES[code]).replace(/^ال/, "")).test(text),
  );
  const written = areas
    .map((area) => ({ area, name: simplify(area.name) }))
    .filter(({ name }) => text.split(name).length > 1 && words(name).test(text));
  // «حي الحسين الجديد» يغلب «حي الحسين»
  const exact = written
    .filter(({ name }) => !written.some((w) => w.name !== name && w.name.includes(name)))
    .map(({ area }) => area)
    .filter((area) => named.length === 0 || named.includes(area.governorate));
  return { named, written, exact };
}

/** عنوان جديد يذكر منطقة أو محافظة غير التي حُسبت أجرتها */
export function namesElsewhere(
  address: string,
  here: { areaId: number | null; governorate: Area["governorate"] },
  areas: readonly KnownArea[],
): boolean {
  const { named, exact } = placesNamed(simplify(address), areas);
  const isOtherArea = exact.length > 0 && !exact.some(({ id }) => id === here.areaId);
  return isOtherArea || (named.length > 0 && !named.includes(here.governorate));
}

/** منطقة واحدة معروفة، ومحافظتها. اسم مكرر في محافظتين يحتاج ذكر المحافظة */
function placeIn(text: string, areas: readonly KnownArea[]) {
  const { named, written, exact } = placesNamed(text, areas);
  const [governorate] = named.length === 1 ? named : [];
  const [only] = exact.length === 1 ? exact : [];
  return {
    areaId: only?.id ?? null,
    governorate: only?.governorate ?? governorate ?? null,
    names: [...named.map((code) => simplify(GOVERNORATES[code])), ...written.map((w) => w.name)],
  };
}

/** سطر فيه اسم فقط. إذا احتمل سطران أن يكونا الاسم فلا نختار */
function nameIn(lines: readonly string[], places: readonly string[]): string | null {
  const found: string[] = [];
  for (const line of lines) {
    const plain = simplify(line);
    const label = plain.match(NAME_LABEL)?.[0] ?? "";
    const rest = plain.slice(label.length);
    const isName =
      NAME.test(rest) &&
      (label !== "" || rest.includes(" ")) &&
      !NOT_A_NAME.test(rest) &&
      !places.some((place) => rest.includes(place));
    if (!isName) continue;
    const name = line.slice(label.length);
    if (label) return name;
    found.push(name);
  }
  return found.length === 1 ? (found[0] ?? null) : null;
}

export function readCustomerMessage(message: string, areas: readonly KnownArea[]): CustomerMessage {
  let text = message.normalize("NFC").replace(/[\u064B-\u0652\u0640\u200E\u200F]/g, "");
  const phones: string[] = [];
  for (let found = PHONE.exec(simplify(text)); found; found = PHONE.exec(simplify(text))) {
    const phone = normalizeIraqiMobile(found[0]);
    if (phone && !phones.includes(phone)) phones.push(phone);
    text = `${text.slice(0, found.index)}\n${text.slice(found.index + found[0].length)}`;
  }
  const plain = simplify(text);
  const { names, ...place } = placeIn(plain, areas);
  const lines = text
    .split(/[\n،,|]/)
    .map((line) => line.trim().replace(/\s+/g, " "))
    .filter((line) => line !== "");
  const landmarkLine = lines.find((line) => LANDMARK.test(simplify(line))) ?? "";
  const landmark = landmarkLine.slice(simplify(landmarkLine).search(LANDMARK));
  return {
    name: nameIn(lines, names),
    phone: phones[0] ?? null,
    phone2: phones[1] ?? null,
    ...place,
    landmark: landmark || null,
    codAmount: amountIn(plain.replace(DATE, " ")),
  };
}
