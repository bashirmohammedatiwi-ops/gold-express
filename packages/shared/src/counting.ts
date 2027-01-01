/** العدد ومعدوده كما يُقرآن: شحنة واحدة، شحنتان، 3 شحنات، 11 شحنة. بلا هذا نكتب «14 قضايا» */
import { formatNumber } from "./format.ts";

interface Forms {
  one: string;
  /** المثنى فاعلاً، ثم بعد حرف جر أو فعل يقع عليه */
  two: readonly [string, string];
  /** من 3 إلى 10 */
  few: string;
  /** من 11 إلى 99 */
  many: string;
  /** المئات وما بعدها، والصفر */
  hundreds: string;
}

/** المؤنث بالتاء لا يتغير بعد العشرة */
const feminine = (stem: string, few: string): Forms => ({
  one: `${stem}ة`,
  two: [`${stem}تان`, `${stem}تين`],
  few,
  many: `${stem}ة`,
  hundreds: `${stem}ة`,
});
const masculine = (one: string, few: string): Forms => ({
  one,
  two: [`${one}ان`, `${one}ين`],
  few,
  many: `${one}اً`,
  hundreds: one,
});

const NOUNS = {
  shipment: feminine("شحن", "شحنات"),
  task: feminine("مهم", "مهام"),
  job: masculine("عمل", "أعمال"),
  case: feminine("قضي", "قضايا"),
  trip: feminine("رحل", "رحلات"),
  request: masculine("طلب", "طلبات"),
  line: masculine("سطر", "أسطر"),
  call: masculine("اتصال", "اتصالات"),
  account: masculine("حساب", "حسابات"),
  branch: masculine("فرع", "فروع"),
  gap: masculine("فرق", "فروق"),
  merchant: masculine("تاجر", "تجار"),
  change: masculine("تغيير", "تغييرات"),
  time: feminine("مر", "مرات"),
  day: masculine("يوم", "أيام"),
  hour: feminine("ساع", "ساعات"),
  minute: feminine("دقيق", "دقائق"),
  visit: feminine("زيار", "زيارات"),
  ticket: feminine("تذكر", "تذاكر"),
  meter: masculine("متر", "أمتار"),
  area: feminine("منطق", "مناطق"),
  user: masculine("مستخدم", "مستخدمين"),
  courier: masculine("مندوب", "مندوبين"),
} satisfies Record<string, Forms>;
export type Counted = keyof typeof NOUNS;

function formOf(count: number, noun: Counted): string {
  const { one, few, many, hundreds } = NOUNS[noun];
  if (count === 1) return one;
  const rest = count % 100;
  if (rest >= 3 && rest <= 10) return few;
  return rest > 10 ? many : hundreds;
}

/** place: «object» بعد حرف جر أو فعل يقع عليه، فتُكتب «من شحنتين» لا «من شحنتان» */
export function counted(
  count: number,
  noun: Counted,
  place: "subject" | "object" = "subject",
): string {
  if (count === 1) return `${NOUNS[noun].one} ${NOUNS[noun].one.endsWith("ة") ? "واحدة" : "واحد"}`;
  if (count === 2) return NOUNS[noun].two[place === "subject" ? 0 : 1];
  return `${formatNumber(count)} ${formOf(count, noun)}`;
}

/** العدد بخط كبير ومعدوده بجانبه. المثنى كلمة واحدة، فهو نفسه العدد */
export const countedParts = (count: number, noun: Counted): [figure: string, noun: string] =>
  count === 2 ? [NOUNS[noun].two[0], ""] : [formatNumber(count), formOf(count, noun)];
