/**
 * اتصال يعطي اسماً للاستعلام المتكرر، فتحفظ القاعدة خطته ولا تعيد التفكير فيه كل مرة.
 * كل طلب عندنا عشرات الاستعلامات القصيرة، والتخطيط لها مع سياسات العزل أطول من تنفيذها.
 * الاسم من النص نفسه، فيتفق عليه كل السيرفرات خلف PgBouncer.
 *
 * والخطة المحفوظة لا ترى القيم. لو بقيت الحالة «في المخزن» قيمةً لما عرفت القاعدة أن فهرس الشحنات
 * المفتوحة يكفي، فتمر على كل ما دخل الفرع منذ فُتح: عمل المخزن 26 م.ث أول الأمر، ثم 1375. لذلك
 * تُكتب رموزنا (الحالة والنوع والاتجاه) في النص نفسه، ولكل رمز خطته.
 *
 * والثقيل لا يُحفظ: التخطيط له جزء صغير من وقته، والخطة التي ترى الأيام والفرع أسرع منه مرتين وأكثر
 * (تقرير المندوبين 126 م.ث يخططها كل مرة، و553 بخطة محفوظة).
 *
 * وترحيل يغيّر ما ترجعه دالة أو نوع عمود يُبطل الخطة المحفوظة، والاتصال بالقاعدة يبقى عليها ساعة خلف
 * PgBouncer ولو بُدّل السيرفر. PgBouncer يعرف الاستعلام بنصه، فأول رفض يغيّر النص، وما بعده خطة جديدة.
 */
import { createHash } from "node:crypto";
import { Client, DatabaseError } from "pg";

/** ما يتكرر أقل لا يستحق ذاكرة في كل اتصال */
const FREQUENT_AFTER = 20;
const MOST_NAMES = 200;
/** نصوص نعدّها قبل أن نبدأ العد من جديد. فيها ما يتغير طول قائمته في كل مرة */
const MOST_COUNTED = 5000;
/** م.ث. ما يأخذ أكثر منها يُخطط كل مرة */
const HEAVY = 50;

/** الأقدم استعمالاً أولها، وهو الذي يخرج حين تمتلئ */
const names = new Map<string, string>();
const heavy = new Set<string>();
const runs = new Map<string, number[]>();
/** كم مرة أبطل ترحيل خططنا منذ بدأ السيرفر */
let renewals = 0;
const isStale = (error: unknown): boolean =>
  error instanceof DatabaseError &&
  error.code === "0A000" &&
  error.message.startsWith("cached plan must not change");

/**
 * بعد كل عشرين مرة نحكم على النص بأوسطها، فلا يظلمه قرص بارد ولا طلب انتظر غيره. ويبقى الحكم بعد
 * التسمية: ما كان سريعاً ثم ثقُل بخطته المحفوظة يعود إلى التخطيط، ولا يُسمى ثانية.
 */
export function learn(text: string, took: number): void {
  if (heavy.has(text)) return;
  const times = runs.get(text) ?? [];
  times.push(took);
  if (times.length < FREQUENT_AFTER) {
    if (runs.size >= MOST_COUNTED) runs.clear();
    runs.set(text, times);
    return;
  }
  runs.delete(text);
  const usual = times.sort((a, b) => a - b)[FREQUENT_AFTER / 2] ?? 0;
  if (usual >= HEAVY) {
    names.delete(text);
    if (heavy.size >= MOST_COUNTED) heavy.clear();
    heavy.add(text);
  } else if (!names.has(text)) {
    const [oldest] = names.keys();
    if (oldest !== undefined && names.size >= MOST_NAMES) names.delete(oldest);
    names.set(text, `q_${createHash("sha256").update(text).digest("hex").slice(0, 32)}`);
  }
}
export function nameOf(text: string): string | undefined {
  const name = names.get(text);
  if (name === undefined) return undefined;
  names.delete(text);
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
  override query: Query = ((config: unknown, values: unknown, ...rest: unknown[]) => {
    const statement = statementOf(config, values);
    if (!statement) return Reflect.apply(super.query, this, [config, values, ...rest]);
    const { text } = statement;
    const name = nameOf(text);
    const at = renewals;
    const mark = at === 0 ? "" : ` /* ${at} */`;
    const started = performance.now();
    const answer: unknown = Reflect.apply(super.query, this, [
      {
        ...(config as object),
        ...(name ? { text: text + mark, name: `${name}_${at}` } : { text }),
      },
      statement.values,
      ...rest,
    ]);
    if (!(answer instanceof Promise)) return answer;
    return answer.then(
      (result) => {
        learn(text, performance.now() - started);
        return result;
      },
      (error) => {
        // رُفض معه طلبات أُرسلت قبل التبديل، ولا يبدّل إلا أولها
        if (at === renewals && isStale(error)) renewals += 1;
        throw error;
      },
    );
  }) as Query;
}

/** drizzle يرسل النص في كائن وقيمه بعده. ما بلا قيم أوامر لا تتكرر */
function statementOf(config: unknown, values: unknown) {
  if (typeof config !== "object" || config === null || !("text" in config)) return null;
  if (typeof config.text !== "string" || !Array.isArray(values) || values.length === 0) return null;
  return withCodes(config.text, values);
}
