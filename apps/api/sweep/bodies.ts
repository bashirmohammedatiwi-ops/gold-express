/** يكتب جسم الطلب من وصف حقوله: مرة كما يكتبه صادق، ومرة كما يكتبه من يريد إسقاطنا */
import { EXAMPLES } from "./examples.ts";
import { absentLike, idNamed } from "./ids.ts";
import { nameOf, type Operation, resolved, type Schema } from "./paths.ts";

const typeOf = ({ type, properties }: Schema): string => {
  const known = Array.isArray(type) ? type.find((one) => one !== "null") : type;
  return known ?? (properties ? "object" : "string");
};

/**
 * الرقم الذي يُكتب في حقل بهذا الاسم. null: ليس لمن يرسل منه شيء، فيُترك فارغاً إذا قُبل فارغاً،
 * وإلا فرقم لا وجود له
 */
export type Pick = (name: string) => Promise<string | null | undefined>;

/** جسم الطلب كله، وما كتبناه له بأيدينا إذا كان الوصف وحده لا يكفي ليُقبل */
export async function bodyOf(operation: Operation, pick: Pick = idNamed): Promise<unknown> {
  const { body } = operation;
  if (!body) return undefined;
  const written = await honest(body, "", pick);
  const example = EXAMPLES[nameOf(operation)];
  return example ? { ...(written as object), ...example } : written;
}

/** أقرب ما يُقبل: كل حقل بنوعه وحده الأدنى، والأرقام لأشياء موجودة عند غيره */
export async function honest(schema: Schema, name = "", pick: Pick = idNamed): Promise<unknown> {
  const { anyOf, oneOf, allOf, ...own } = resolved(schema);
  const [first] = anyOf ?? oneOf ?? allOf ?? [];
  if (first) return honest(first, name, pick);
  if (own.const !== undefined) return own.const;
  if (own.enum) return own.enum[0];
  const type = typeOf(own);
  const wanted = type === "object" || type === "boolean" ? undefined : await pick(name);
  if (wanted === null && own.nullable) return null;
  if (wanted === null && type === "array" && !own.minItems) return [];
  const picked = wanted === null ? absentLike((await idNamed(name)) ?? "") : wanted;
  switch (type) {
    case "object": {
      const fields = Object.entries(own.properties ?? {});
      return Object.fromEntries(
        await Promise.all(
          fields.map(async ([key, field]) => [key, await honest(field, key, pick)]),
        ),
      );
    }
    case "array":
      return own.items ? [await honest(own.items, name, pick)] : [];
    case "boolean":
      return true;
    case "integer":
    case "number":
      return Number(picked ?? Math.max(1, own.minimum ?? 1));
    default: {
      // صورة الهاتف رقمها منه، وصورة السيرفر رقمها منا، واسم الحقل واحد
      const isWrong = own.format === "uuid" && picked !== undefined && !picked.includes("-");
      return picked === undefined || isWrong ? textFor(own, name) : picked;
    }
  }
}

/** أسماء حقول الجسم مهما كانت داخله */
export function fieldsOf({ body }: Operation): Set<string> {
  const names = new Set<string>();
  const read = (schema: Schema, depth: number) => {
    if (depth > 6) return;
    const { anyOf = [], oneOf = [], allOf = [], items, properties = {} } = resolved(schema);
    for (const one of [...anyOf, ...oneOf, ...allOf, ...(items ? [items] : [])])
      read(one, depth + 1);
    for (const [name, field] of Object.entries(properties)) {
      names.add(name);
      read(field, depth + 1);
    }
  };
  if (body) read(body, 0);
  return names;
}

function textFor({ format, minLength = 0 }: Schema, name: string): string {
  if (/phone/i.test(name)) return name.startsWith("emergency") ? "104" : "07701234567";
  if (name === "province") return "بغداد";
  if (name === "leavesAt") return "08:00";
  if (name === "role") return "accountant";
  if (/code$/i.test(name)) return "123456";
  if (format === "uuid") return nextUuid();
  if (format === "date") return new Date().toISOString().slice(0, 10);
  if (format === "date-time") return new Date().toISOString();
  if (format === "uri") return "https://shop.example.com/hook";
  return "نص الفحص ".repeat(Math.ceil(Math.max(minLength, 6) / 9)).trim();
}

let uuids = 0;
/** أرقام لا تتكرر، وهي نفسها في كل تشغيل */
const nextUuid = () => `00000000-0000-4000-8000-${String(uuids++).padStart(12, "0")}`;

const deep = JSON.parse(`${"[".repeat(500)}${"]".repeat(500)}`);
/** قيم تُسقط ما لا يفحص مدخله */
export const HOSTILE: readonly unknown[] = [
  ...[null, "", "\ud800", "\0", "x".repeat(20_000), "constructor", "'; select 1; --", "%_\\"],
  ...[-1, 0, 1.5, 2_147_483_647, 2_147_483_648, 1e308, Number.MAX_SAFE_INTEGER, "NaN"],
  ...[[], {}, [null], deep, { __proto__: null, constructor: 1 }],
];

/** الجسم الصادق وفيه حقل واحد مؤذٍ، فيصل إلى ما بعد فحص بقية الحقول */
export async function* spoiled(operation: Operation): AsyncGenerator<unknown> {
  const good = await bodyOf(operation);
  for (const bad of HOSTILE) yield* spoiledAt(good, bad);
}
/** القيمة المؤذية في كل موضع: مكان الجسم كله، ومكان كل حقل فيه مهما كان داخله */
function* spoiledAt(good: unknown, bad: unknown): Generator<unknown> {
  yield bad;
  if (typeof good !== "object" || good === null) return;
  for (const [key, value] of Object.entries(good)) {
    for (const one of spoiledAt(value, bad)) {
      yield Array.isArray(good) ? good.with(Number(key), one) : { ...good, [key]: one };
    }
  }
}
