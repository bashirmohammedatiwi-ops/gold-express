/**
 * اتصال يعطي اسماً للاستعلام المتكرر، فتحفظ القاعدة خطته ولا تعيد التفكير فيه كل مرة.
 * كل طلب عندنا عشرات الاستعلامات القصيرة، والتخطيط لها مع سياسات العزل أطول من تنفيذها.
 * الاسم من النص نفسه، فيتفق عليه كل السيرفرات خلف PgBouncer.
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

type Query = Client["query"];
export class RememberingClient extends Client {
  override query: Query = ((config: unknown, ...rest: unknown[]) =>
    Reflect.apply(super.query, this, [named(config, rest), ...rest])) as Query;
}

/** drizzle يرسل النص في كائن وقيمه بعده. ما بلا قيم أوامر لا تتكرر */
function named(config: unknown, [values]: unknown[]): unknown {
  if (typeof config !== "object" || config === null || !("text" in config)) return config;
  const { text } = config;
  if (typeof text !== "string" || !Array.isArray(values) || values.length === 0) return config;
  const name = nameOf(text);
  return name === undefined ? config : { ...config, name };
}
