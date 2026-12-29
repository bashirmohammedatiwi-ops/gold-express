/**
 * من يعدّ النقد لا يعرف المطلوب قبل أن يعدّه، من أي شاشة أو ملف أو مجموع. يقرأ كل ما يفتحه، ثم يصل
 * إلى عهدة غيره نقد جديد، ثم يقرأه من جديد: ما تغيّر بقدر ذلك النقد كشفه، ولو لم يُكتب فيه المبلغ نفسه.
 */
import { deliver, IN_BOX, NUMBERS, putInBox, REMITTED, remit } from "./counting-day.ts";
import { urlsOf } from "./ids.ts";
import { textOf } from "./leaks.ts";
import { ask, hire, staff, type Visitor } from "./logins.ts";
import { type Operation, operations } from "./paths.ts";
import { busiest, busyBranch } from "./people.ts";
import { each, type Finding, isFile, needed, type Result } from "./requests.ts";

interface Counter {
  visitor: Visitor;
  /** ما سيعدّه: لا يعرفه، ولا يعرف منه */
  secrets: number[];
  /** ما تحرك معه وليس سراً عليه. المجموع الذي فيه الاثنان يكشف السر أيضاً */
  others: number[];
}
type Read = Map<string, Map<string, number>>;

const courierId = await hire("courier", "branch", busyBranch);
const cashier = await hire("accountant", "branch", busyBranch);
const counters = {
  cashier: await staff("محاسب الفرع", cashier),
  witness: await staff("مشرف يشهد", await hire("supervisor", "branch", busyBranch)),
  office: await staff("محاسب الإدارة", await hire("accountant", "company", null)),
};

/** ما حدث في هذا الفرع: هو المجرَّب، لا أول ما في الشركة */
const HERE: Record<string, string> = {
  ...{ couriers: courierId, users: courierId, merchants: busiest, branches: busyBranch },
};
const reads = operations.filter(({ method, door }) => method === "GET" && door === "staff");

export async function counting(): Promise<Result> {
  const visitors = Object.values(counters);
  const before = new Map<Visitor, Read>();
  for (const visitor of visitors) before.set(visitor, await readAll(visitor));
  const day = await deliver(courierId, await staff("المندوب", courierId));
  await putInBox(cashier);
  await remit();
  for (const [word, id] of Object.entries(day.ids)) HERE[word] = id;

  const findings: Finding[] = [];
  let tried = 0;
  const watched: Counter[] = [
    {
      visitor: counters.cashier,
      secrets: [...day.secrets, IN_BOX],
      others: [REMITTED],
    },
    { visitor: counters.witness, secrets: day.secrets, others: [IN_BOX, REMITTED] },
    { visitor: counters.office, secrets: [REMITTED], others: [IN_BOX] },
  ];
  for (const { visitor, secrets, others } of watched) {
    const known = before.get(visitor) ?? new Map();
    const telling = tellingOf(secrets, others);
    for (const [url, now] of await readAll(visitor)) {
      tried += 1;
      for (const [place, value] of now) {
        const was = known.get(url)?.get(place);
        const isTold = secrets.includes(value) || (was !== undefined && telling.has(value - was));
        if (!isTold || was === value) continue;
        findings.push({ probe: visitor.name, path: url, what: `${place}: ${was} ← ${value}` });
      }
    }
    if (visitor === counters.office) continue;
    for (const [url, body] of await searched(visitor)) {
      tried += 1;
      if (day.numbers.some((number) => body.includes(number))) {
        findings.push({ probe: visitor.name, path: url, what: "الفلتر بالمبلغ يعرفه" });
      }
    }
  }
  return { tried, findings, unclear: [] };
}

/** كل فرق يُعرف منه السر: هو وحده، أو معه ما يعرفه من غيره */
function tellingOf(secrets: number[], others: number[]): Set<number> {
  let sums = [0];
  for (const other of others) sums = sums.flatMap((sum) => [sum, sum + other, sum - other]);
  return new Set(secrets.flatMap((secret) => sums.flatMap((sum) => [secret + sum, -secret + sum])));
}

async function readAll(visitor: Visitor): Promise<Read> {
  const found: Read = new Map();
  // الملف من قراءة القائمة نفسها، وكتابته أبطأ منها بكثير، فيكفيه من يعدّ أكثر من غيره
  const open = reads.filter((one) => visitor === counters.cashier || !isFile(one));
  await each(open, async (operation) => {
    for (const url of await placesOf(operation)) {
      const response = await ask(visitor, { method: "GET", url });
      if (response.statusCode === 200) found.set(url, numbersIn(await textOf(response)));
    }
  });
  return found;
}

/** المسار بلا فلاتر، ثم بفلتر المندوب والتاجر كل منهما وحده. والملف مثل قائمته */
async function placesOf(operation: Operation): Promise<string[]> {
  const plain = await atHere(operation);
  if (!plain) return [];
  if (isFile(operation)) return [plain];
  const filters = operation.query.filter(({ name }) => ["courierId", "merchantId"].includes(name));
  const mark = plain.includes("?") ? "&" : "?";
  return [
    plain,
    ...filters.map(
      ({ name }) => `${plain}${mark}${name}=${name === "courierId" ? courierId : busiest}`,
    ),
  ];
}

async function atHere(operation: Operation): Promise<string | undefined> {
  const [first] = await urlsOf(operation);
  if (!first) return undefined;
  const parts = first.split("/");
  const words = operation.path.split("/");
  const path = parts.map((part, at) =>
    words[at]?.startsWith("{") ? (HERE[words[at - 1] ?? ""] ?? part) : part,
  );
  return needed({ ...operation, path: path.join("/") });
}

/** قائمة بفلتر المبلغ نفسه: وجود الشحنة فيها يكفي ليُعرف مبلغها */
async function searched(visitor: Visitor): Promise<[string, string][]> {
  const found: [string, string][] = [];
  const LIMITS = /^(min|max)\w*(Amount|Cod)?$|Amount$/;
  await each(reads, async (operation) => {
    const limits = operation.query.filter(({ name }) => LIMITS.test(name));
    const plain = limits.length > 0 && (await atHere(operation));
    if (!plain) return;
    for (const amount of NUMBERS) {
      const params = limits.map(({ name }) => `${name}=${amount}`).join("&");
      const url = `${plain}${plain.includes("?") ? "&" : "?"}${params}`;
      found.push([url, await textOf(await ask(visitor, { method: "GET", url }))]);
    }
  });
  return found;
}

/**
 * كل رقم وموضعه. السطر يُعرف باسمه أو رقمه لا بترتيبه، فلا يُقارن بغيره إذا سبقه سطر جديد. والرقم
 * داخل جملة رقم أيضاً
 */
function numbersIn(text: string): Map<string, number> {
  const found = new Map<string, number>();
  const walk = (value: unknown, place: string) => {
    if (typeof value === "number") found.set(place, value);
    else if (typeof value === "string") {
      const inside = value.match(/\d[\d,]{3,}/g) ?? [];
      for (const [at, one] of inside.entries()) {
        found.set(`${place}~${at}`, Number(one.replaceAll(",", "")));
      }
    } else if (Array.isArray(value)) {
      for (const [at, one] of value.entries()) walk(one, `${place}[${keyOf(one) ?? at}]`);
    } else if (value !== null && typeof value === "object") {
      for (const [name, one] of Object.entries(value)) walk(one, `${place}.${name}`);
    }
  };
  try {
    walk(JSON.parse(text), "");
  } catch {
    walk(text, "");
  }
  return found;
}

const KEYS = ["id", "number", "courierId", "branchId", "merchantId", "day", "item", "kind", "name"];
/** سطر الملف باسمه في أول خلية، وسطر القائمة برقمه */
function keyOf(row: unknown): string | undefined {
  if (Array.isArray(row)) {
    const [first] = row;
    return typeof first === "string" ? first : undefined;
  }
  if (row === null || typeof row !== "object") return undefined;
  const values = row as Record<string, unknown>;
  const key = KEYS.find((name) => values[name] !== undefined && values[name] !== null);
  return key && String(values[key]);
}
