/** شكل ما تعتمد عليه نسخ تطبيقي الهاتف المنشورة، وما الذي يكسرها إذا تغيّر */

/** قيمة، أو قائمة، أو حقول. «?» بعد الاسم: قد يغيب، و«~»: قد يكون null */
export type Shape = string | [Shape] | { [name: string]: Shape };
export type Contract = Record<string, Shape>;

interface Schema {
  type?: string;
  nullable?: boolean;
  enum?: unknown[];
  items?: Schema;
  properties?: Record<string, Schema>;
  additionalProperties?: boolean | Schema;
  required?: string[];
  anyOf?: Schema[];
  oneOf?: Schema[];
}
interface Operation {
  parameters?: { in: string; name: string; required?: boolean; schema: Schema }[];
  requestBody?: { required?: boolean; content: Record<string, { schema: Schema }> };
  responses: Record<string, { content?: Record<string, { schema: Schema }> }>;
}
export type Paths = Record<string, Record<string, Operation>>;

/** مسارات الموظفين التي يفتحها تطبيق المندوب. وما تحت merchant-app وcourier-app كله للتطبيقين */
export const STAFF_ROUTES = new Set([
  "GET /api/health",
  "GET /api/auth/me",
  "GET /api/auth/device",
  ...["login", "logout", "password"].map((step) => `POST /api/auth/${step}`),
  "POST /api/shipments/{}/operations",
  "POST /api/shipments/{}/amounts",
  "POST /api/shipments/{}/amounts/whole",
  "POST /api/changes/{}/answer",
  "POST /api/cash-closings/{}/answer",
  "POST /api/couriers/{}/day/accept",
  "POST /api/pickups/{}/set-out",
  "POST /api/pickups/{}/miss",
  "POST /api/handovers",
  "POST /api/handovers/by-label",
  "GET /api/handovers/{}",
  ...["items", "items/remove", "send", "without-app", "call-off"].map(
    (step) => `POST /api/handovers/{}/${step}`,
  ),
  ...["packing", "packing/agreed", "value", "leave"].map(
    (step) => `POST /api/handovers/{}/${step}`,
  ),
]);
const OWN = /^\w+ \/api\/(merchant-app\/|courier-app\/|exports\/my-)/;
export const isForApps = (route: string) => OWN.test(route) || STAFF_ROUTES.has(route);

const mark = (name: string, schema: Schema, isRequired: boolean): string =>
  `${name}${isRequired ? "" : "?"}${schema.nullable ? "~" : ""}`;

function shapeOf(schema: Schema): Shape {
  const forms = schema.oneOf ?? schema.anyOf;
  if (forms) return Object.fromEntries(forms.map((form, i) => [`|${i}`, shapeOf(form)]));
  if (schema.type === "array") return [shapeOf(schema.items ?? {})];
  if (schema.type === "object") {
    const { properties = {}, required = [], additionalProperties: rest } = schema;
    const fields = Object.entries(properties).map(([name, field]) => [
      mark(name, field, required.includes(name)),
      shapeOf(field),
    ]);
    if (typeof rest === "object") fields.push(["*?", shapeOf(rest)]);
    return Object.fromEntries(fields);
  }
  const values = schema.enum?.filter((value) => typeof value === "string") ?? [];
  return values.length > 0 ? `=${values.sort().join("|")}` : (schema.type ?? "any");
}

/** المسارات التي يفتحها التطبيقان، وفي كل واحد ما يرسله التطبيق وما يقرأه */
export function contractOf(paths: Paths): Contract {
  const contract: Contract = {};
  for (const [path, methods] of Object.entries(paths)) {
    for (const [method, { parameters = [], requestBody, responses }] of Object.entries(methods)) {
      const route = `${method.toUpperCase()} ${path.replace(/\{\w+\}/g, "{}")}`;
      if (!isForApps(route)) continue;
      const json = (content?: Record<string, { schema: Schema }>) =>
        shapeOf(content?.["application/json"]?.schema ?? {});
      const good = Object.entries(responses).filter(([code]) => code.startsWith("2"));
      contract[route] = {
        query: Object.fromEntries(
          parameters
            .filter((one) => one.in === "query")
            .map((one) => [mark(one.name, one.schema, one.required === true), shapeOf(one.schema)]),
        ),
        ...(requestBody && { body: json(requestBody.content) }),
        ...(good[0] && { answer: json(good[0][1].content) }),
      };
      contract["كل خطأ"] ??= { answer: json(responses["4XX"]?.content) };
    }
  }
  return contract;
}

const isGroup = (shape: Shape): shape is { [name: string]: Shape } =>
  typeof shape === "object" && !Array.isArray(shape);
const isForms = (shape: Shape): shape is { [name: string]: Shape } =>
  isGroup(shape) && "|0" in shape;
const formsOf = (shape: Shape): Shape[] => (isForms(shape) ? Object.values(shape) : [shape]);
const kindOf = (shape: Shape): string => {
  if (typeof shape !== "string") return Array.isArray(shape) ? "list" : "fields";
  return shape.startsWith("=") ? "string" : shape;
};

/** `from` يكتب و`to` يقرأ: ما الذي يكتبه الأول ولا يفهمه الثاني */
function unread(from: Shape, to: Shape, at: string, isAnswer: boolean): string[] {
  if (isForms(from) || isForms(to)) {
    const lost = formsOf(from).filter((form) =>
      formsOf(to).every((other) => unread(form, other, at, isAnswer).length > 0),
    );
    return lost.length > 0 ? [`${at}: شكل من أشكاله لم يعد مفهوماً`] : [];
  }
  if (to === "any" || (from === "integer" && to === "number")) return [];
  if (kindOf(from) !== kindOf(to)) return [`${at}: كان ${kindOf(isAnswer ? to : from)}`];
  if (Array.isArray(from) && Array.isArray(to)) return unread(from[0], to[0], `${at}[]`, isAnswer);
  if (isGroup(from) && isGroup(to)) return unreadFields(from, to, at, isAnswer);
  // قيمة جديدة في الجواب يقرؤها التطبيق «غير معروف» ويكمل. أما السيرفر فيرد ما لا يعرفه
  if (isAnswer || typeof to !== "string" || !to.startsWith("=")) return [];
  const known = to.slice(1).split("|");
  const sent = String(from).startsWith("=") ? String(from).slice(1).split("|") : ["أي نص"];
  return sent.filter((value) => !known.includes(value)).map((value) => `${at}: لا يقبل ${value}`);
}

function unreadFields(
  from: { [name: string]: Shape },
  to: { [name: string]: Shape },
  at: string,
  isAnswer: boolean,
): string[] {
  const bare = (name: string) => name.replace(/[?~]+$/, "");
  const written = new Map(
    Object.entries(from).map(([name, shape]) => [bare(name), { name, shape }]),
  );
  const read = new Map(Object.entries(to).map(([name, shape]) => [bare(name), { name, shape }]));
  const problems: string[] = [];
  for (const [field, { name, shape }] of read) {
    const source = written.get(field);
    const where = `${at}.${field}`;
    if (!source) {
      // التطبيق كان يقرأ الحقل فلا يُحذف ولو كان فارغاً أحياناً. والسيرفر لا يطلب ما لا يعرفه القديم
      if (isAnswer) problems.push(`${where}: حُذف`);
      else if (!name.includes("?")) problems.push(`${where}: صار مطلوباً والقديم لا يرسله`);
      continue;
    }
    // الغياب وnull شيء واحد عند التطبيق حين يقرأ، ومختلفان عند السيرفر حين يستلم
    const isLoose = isAnswer
      ? /[?~]$/.test(name) || !/[?~]$/.test(source.name)
      : ["?", "~"].every((sign) => name.includes(sign) || !source.name.includes(sign));
    if (!isLoose) problems.push(`${where}: صار ${isAnswer ? "يغيب أو null" : "مطلوباً"}`);
    problems.push(...unread(source.shape, shape, where, isAnswer));
  }
  if (isAnswer) return problems;
  const dropped = [...written.keys()].filter((field) => !read.has(field) && !read.has("*"));
  return [...problems, ...dropped.map((field) => `${at}.${field}: لم يعد يُستلم`)];
}

/** ما يكسر نسخة منشورة: السيرفر الآن أمام ما كان يوم نُشرت */
export function breaks(was: Contract, now: Contract): string[] {
  return Object.entries(was).flatMap(([route, before]) => {
    const after = now[route];
    if (!after) return [`${route}: حُذف المسار`];
    if (!isGroup(before) || !isGroup(after)) return [];
    return ["query", "body", "answer"].flatMap((part) => {
      const [old, fresh] = [before[part] ?? {}, after[part] ?? {}];
      return part === "answer"
        ? unread(fresh, old, `${route} الجواب`, true)
        : unread(old, fresh, `${route} الطلب`, false);
    });
  });
}
