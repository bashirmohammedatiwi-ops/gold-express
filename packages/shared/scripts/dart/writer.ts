/** من JSON Schema إلى Dart: أصناف تُقرأ من جواب السيرفر، وقوائم مغلقة بأسمائها العربية */

interface Schema {
  $ref?: string;
  type?: string | string[];
  enum?: string[];
  anyOf?: Schema[];
  items?: Schema;
  properties?: Record<string, Schema>;
  required?: string[];
  additionalProperties?: Schema | boolean;
}
type FieldValue = string | number | boolean | { list: string; values: readonly string[] };
export interface DartEnum {
  name: string;
  values: readonly string[];
  fields: Record<string, (value: string) => FieldValue>;
}
interface Source {
  models: Record<string, object>;
  enums: readonly DartEnum[];
  constants: Record<string, number>;
  /** كلمات تتبدل في تطبيق التاجر: جملة كاملة، ثم كلمة بعد كلمة */
  words: { sentences: Record<string, string>; patterns: readonly [RegExp, string][] };
}
/** النوع، وكيف يُقرأ من قيمة JSON */
interface DartType {
  name: string;
  read: (json: string) => string;
}

const HEADER = `// dart format off
// ignore_for_file: type=lint
// يكتبه packages/shared/scripts/to-dart.ts من عقود السيرفر. لا يُعدّل باليد.
`;
/** كلمات محجوزة في Dart */
const RESERVED = new Set(["default", "new", "return", "switch", "case", "is", "in", "class"]);

const camel = (text: string): string =>
  text.replace(/[._-]+(\w)/g, (_, letter: string) => letter.toUpperCase());
const pascal = (text: string): string => {
  const name = camel(text);
  return name.charAt(0).toUpperCase() + name.slice(1);
};
const valueName = (value: string): string => {
  const name = camel(value);
  return RESERVED.has(name) ? `${name}Value` : name;
};
/** code حقل في كل قائمة نكتبها، فلا تحمل قيمة منها اسمه */
const enumValue = (value: string): string => (value === "code" ? "codeValue" : valueName(value));
const quoted = (text: string): string => `'${text.replace(/[\\'$]/g, "\\$&")}'`;

export function writeDart({ models, enums, constants, words }: Source): string {
  const written: string[] = [];
  const known = [...enums];

  /** قائمة صغيرة من قائمة معروفة هي النوع نفسه، مثل أعمال من يُضاف من أعمال الفريق */
  function enumFor(values: readonly string[], suggested: string): string {
    const wider = known.filter((one) => values.every((value) => one.values.includes(value)));
    const found = wider.find((one) => one.values.length === values.length) ?? wider[0];
    if (found) return found.name;
    const made = { name: suggested, values, fields: {} };
    known.push(made);
    written.push(enumText(made));
    return suggested;
  }

  function typeOf(schema: Schema, suggested: string): DartType {
    if (schema.$ref) {
      const name = schema.$ref.replace(/^#/, "");
      return { name, read: (json) => `${name}.fromJson(${json} as Map<String, dynamic>)` };
    }
    const some = withoutNull(schema);
    if (some) {
      const { name, read } = typeOf(some, suggested);
      return { name: `${name}?`, read: (json) => `${json} == null ? null : ${read(json)}` };
    }
    if (schema.enum) {
      const name = enumFor(schema.enum, suggested);
      return { name, read: (json) => `${name}.of(${json} as String)` };
    }
    switch (schema.type) {
      case "string":
        return plain("String");
      case "boolean":
        return plain("bool");
      case "integer":
        return { name: "int", read: (json) => `(${json} as num).toInt()` };
      case "number":
        return { name: "double", read: (json) => `(${json} as num).toDouble()` };
      case "array": {
        const { name, read } = typeOf(schema.items ?? {}, suggested.replace(/s$/, ""));
        return {
          name: `List<${name}>`,
          read: (json) => `[for (final one in ${json} as List<dynamic>) ${read("one")}]`,
        };
      }
      case "object": {
        if (schema.properties) {
          written.push(classText(suggested, schema));
          return typeOf({ $ref: suggested }, suggested);
        }
        const { name, read } = typeOf(schema.additionalProperties as Schema, suggested);
        return {
          name: `Map<String, ${name}>`,
          read: (json) =>
            `{for (final MapEntry(:key, :value) in (${json} as Map<String, dynamic>).entries) key: ${read("value")}}`,
        };
      }
      default:
        throw new Error(`no Dart type for ${suggested}: ${JSON.stringify(schema)}`);
    }
  }

  function classText(name: string, { properties = {}, required = [] }: Schema): string {
    const fields = Object.entries(properties).map(([key, schema]) => {
      const optional = !required.includes(key);
      const wanted = optional ? { anyOf: [schema, { type: "null" }] } : schema;
      return { key, field: valueName(key), type: typeOf(wanted, name + pascal(key)) };
    });
    return [
      `class ${name} {`,
      `  const ${name}({${fields.map(({ field }) => `required this.${field}`).join(", ")}});`,
      `  factory ${name}.fromJson(Map<String, dynamic> json) => ${name}(`,
      ...fields.map(({ key, field, type }) => `    ${field}: ${type.read(`json['${key}']`)},`),
      "  );",
      ...fields.map(({ field, type }) => `  final ${type.name} ${field};`),
      "}",
    ].join("\n");
  }

  for (const one of enums) written.push(enumText(one));
  for (const [name, schema] of Object.entries(models)) {
    written.push(classText(name, schema as Schema));
  }
  const values = Object.entries(constants).map(([name, value]) => `const ${name} = ${value};`);
  return `${[HEADER + values.join("\n"), wordsText(words), ...written].join("\n\n")}\n`;
}

const wordsText = ({ sentences, patterns }: Source["words"]): string =>
  [
    "const orderSentences = {",
    ...Object.entries(sentences).map(([from, to]) => `  ${quoted(from)}: ${quoted(to)},`),
    "};",
    "final orderPatterns = [",
    ...patterns.map(([from, to]) => `  (RegExp(r'${from.source}'), ${quoted(to)}),`),
    "];",
  ].join("\n");

/** لما قد يكون null: ما يبقى بعده. وغير ذلك undefined */
function withoutNull({ anyOf, type, ...rest }: Schema): Schema | undefined {
  const [some, none] = anyOf ?? [];
  if (some && none?.type === "null") return some;
  const [kind, last] = Array.isArray(type) ? type : [];
  if (kind && last !== "null") throw new Error(`no Dart type for ${type}`);
  return kind ? { ...rest, type: kind } : undefined;
}

const plain = (name: string): DartType => ({ name, read: (json) => `${json} as ${name}` });

/** unknown لقيمة أضافها السيرفر بعد هذه النسخة من التطبيق، فلا يتوقف القديم */
function enumText({ name, values, fields }: DartEnum): string {
  const keys = Object.keys(fields);
  const types = keys.map((key) => {
    const sample = values[0] === undefined ? "" : fields[key]?.(values[0]);
    if (typeof sample === "object") return `List<${sample.list}>`;
    if (typeof sample === "boolean") return "bool";
    return typeof sample === "number" ? "int" : "String";
  });
  const line = (value: string) =>
    `  ${enumValue(value)}(${[quoted(value), ...keys.map((key) => literal(fields[key]?.(value) ?? ""))].join(", ")}),`;
  const blank = types.map((type) => BLANK[type] ?? "[]");
  return [
    `enum ${name} {`,
    ...values.map(line),
    `  unknown(${["''", ...blank].join(", ")});`,
    `  const ${name}(${["code", ...keys].map((key) => `this.${key}`).join(", ")});`,
    "  final String code;",
    ...keys.map((key, index) => `  final ${types[index]} ${key};`),
    `  static ${name} of(String code) => values.firstWhere((one) => one.code == code, orElse: () => unknown);`,
    "}",
  ].join("\n");
}

const BLANK: Record<string, string> = { String: "''", int: "0", bool: "false" };

function literal(value: FieldValue): string {
  if (typeof value === "string") return quoted(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return `[${value.values.map((one) => `${value.list}.${enumValue(one)}`).join(", ")}]`;
}
