/** يكتب جسم الطلب من وصف حقوله: مرة كما يكتبه صادق، ومرة كما يكتبه من يريد إسقاطنا */
import { idNamed } from "./ids.ts";
import { resolved, type Schema } from "./paths.ts";

const typeOf = ({ type, properties }: Schema): string => {
  const known = Array.isArray(type) ? type.find((one) => one !== "null") : type;
  return known ?? (properties ? "object" : "string");
};

/** أقرب ما يُقبل: كل حقل بنوعه وحده الأدنى، والأرقام لأشياء موجودة عند غيره */
export async function honest(schema: Schema, name = ""): Promise<unknown> {
  const { anyOf, oneOf, allOf, ...own } = resolved(schema);
  const [first] = anyOf ?? oneOf ?? allOf ?? [];
  if (first) return honest(first, name);
  if (own.const !== undefined) return own.const;
  if (own.enum) return own.enum[0];
  switch (typeOf(own)) {
    case "object": {
      const fields = Object.entries(own.properties ?? {});
      return Object.fromEntries(
        await Promise.all(fields.map(async ([key, field]) => [key, await honest(field, key)])),
      );
    }
    case "array":
      return own.items ? [await honest(own.items, name)] : [];
    case "boolean":
      return true;
    case "integer":
    case "number":
      return Number((await idNamed(name)) ?? Math.max(1, own.minimum ?? 1));
    default:
      return (await idNamed(name)) ?? textFor(own, name);
  }
}

function textFor({ format, minLength = 0 }: Schema, name: string): string {
  if (/phone/i.test(name)) return "07701234567";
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
export async function* spoiled(schema: Schema): AsyncGenerator<unknown> {
  const good = await honest(schema);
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
