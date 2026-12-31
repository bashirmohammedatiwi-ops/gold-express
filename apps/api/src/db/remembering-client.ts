/**
 * اتصال يعطي اسماً للاستعلام المتكرر، فتحفظ القاعدة خطته ولا تعيد التفكير فيه كل مرة.
 * كل طلب عندنا عشرات الاستعلامات القصيرة، والتخطيط لها مع سياسات العزل أطول من تنفيذها.
 * الاسم من النص نفسه، فيتفق عليه كل السيرفرات خلف PgBouncer.
 *
 * والخطة المحفوظة لا ترى القيم. لو بقيت الحالة «في المخزن» قيمةً لما عرفت القاعدة أن فهرس الشحنات
 * المفتوحة يكفي، فتمر على كل ما دخل الفرع منذ فُتح: عمل المخزن 26 م.ث أول الأمر، ثم 1375. لذلك
 * تُكتب رموزنا (الحالة والنوع والاتجاه) في النص نفسه، ولكل رمز خطته.
 */
import { createHash } from "node:crypto";
import { Client } from "pg";

/** ما يتكرر أقل لا يستحق ذاكرة في كل اتصال */
const FREQUENT_AFTER = 20;
const MOST_NAMES = 200;
/** نصوص نعدّها قبل أن نبدأ العد من جديد. فيها ما يتغير طول قائمته في كل مرة */
const MOST_COUNTED = 5000;

const uses = new Map<string, number>();
const names = new Map<string, string>();

function nameOf(text: string): string | undefined {
  const known = names.get(text);
  if (known !== undefined || names.size >= MOST_NAMES) return known;
  const count = (uses.get(text) ?? 0) + 1;
  if (count < FREQUENT_AFTER) {
    if (uses.size >= MOST_COUNTED) uses.clear();
    uses.set(text, count);
    return undefined;
  }
  uses.delete(text);
  const name = `q_${createHash("sha256").update(text).digest("hex").slice(0, 32)}`;
  names.set(text, name);
  return name;
}

/** رمز من كودنا: حروف لاتينية صغيرة لا غير، فلا يخرج ما كتبه أحد من علامتي النص */
const CODE = /^[a-z][a-z_]{1,40}$/;
const isCode = (value: unknown): value is string | boolean =>
  typeof value === "boolean" || (typeof value === "string" && CODE.test(value));

/** الرموز حروف في النص، ويُعاد ترقيم ما بقي. بلا نوع كما كانت القيمة، فتفهمها القاعدة كما فهمتها */
export function withCodes(text: string, values: unknown[]): { text: string; values: unknown[] } {
  const kept: unknown[] = [];
  const places = values.map((value) => {
    if (isCode(value)) return `'${value}'`;
    kept.push(value);
    return `$${kept.length}`;
  });
  if (kept.length === values.length) return { text, values };
  const written = text.replace(/\$(\d+)/g, (whole, place) => places[Number(place) - 1] ?? whole);
  return { text: written, values: kept };
}

type Query = Client["query"];
export class RememberingClient extends Client {
  override query: Query = ((config: unknown, values: unknown, ...rest: unknown[]) =>
    Reflect.apply(super.query, this, [...named(config, values), ...rest])) as Query;
}

/** drizzle يرسل النص في كائن وقيمه بعده. ما بلا قيم أوامر لا تتكرر */
function named(config: unknown, values: unknown): [config: unknown, values: unknown] {
  if (typeof config !== "object" || config === null || !("text" in config)) return [config, values];
  if (typeof config.text !== "string" || !Array.isArray(values) || values.length === 0)
    return [config, values];
  const statement = withCodes(config.text, values);
  const name = nameOf(statement.text);
  return [{ ...config, text: statement.text, ...(name && { name }) }, statement.values];
}
