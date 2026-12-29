/** ست محاولات على كل مسار. ما لا يُمنع كما يجب يعود باسمه */
import { honest, spoiled } from "./bodies.ts";
import { idNamed, urlsOf } from "./ids.ts";
import { leaksIn } from "./leaks.ts";
import { nameOf, type Operation, operations } from "./paths.ts";
import { type Asked, ask, crew, insider, outsider, powerless, stranger } from "./people.ts";

export interface Finding {
  probe: string;
  path: string;
  what: string;
}
/** كم مساراً جُرّب، وما لم نستطع الحكم عليه وسببه */
export interface Result {
  tried: number;
  findings: Finding[];
  unclear: string[];
}

/** مفتوحة عمداً: دخول، وصفحة زبون يحمل رمزها، ووثيقة، وفحص السيرفر */
const OPEN =
  /^GET \/(api\/health(\/alarms)?|api\/(merchant|carrier)-app\/auth|v1\/status)$|^\w+ \/api\/(((merchant|carrier)-app\/)?auth\/(log|code$|password$)|track\/)/;
/** ما كتبه هاتف التاجر بلا إنترنت ثم انتهت جلسته: يصل بإثبات الجلسة القديمة في جسمه */
const PROVES_ITSELF = "POST /api/merchant-app/late-shipments";
const isOpen = (operation: Operation) =>
  OPEN.test(nameOf(operation)) || nameOf(operation) === PROVES_ITSELF;
/** لكل من دخل ولو بلا صلاحية: حسابه، ومكان عمله، وتنبيهاته، وملفات نزّلها، وإجراء يخصه هو، وأسماء الأسباب */
const FOR_ANYONE =
  /^(\w+ \/api\/carrier-app\/(me$|home$|parcels)|GET \/api\/reasons$|\w+ \/api\/(auth\/|merchant-app\/((me|place|invites\/accept|push-device)$|notices)|export-files|my-charges$|charges\/\{|exports\/charge$))/;
const LEAVES = /\/log-?out$/;

const isDenied = (status: number) => status === 401 || status === 403 || status === 404;

async function asked(operation: Operation, url: string): Promise<Asked> {
  const { method, query, body } = operation;
  const params = new URLSearchParams();
  for (const { name, required, schema } of query) {
    const value = (await idNamed(name)) ?? (required ? await honest(schema, name) : undefined);
    if (value !== undefined) params.set(name, String(value));
  }
  const search = params.size > 0 ? `?${params}` : "";
  return { method, url: `${url}${search}`, ...(body && { payload: await honest(body) }) };
}

/** لا جواب بلا دخول، ولا بدخول من باب آخر */
export async function strangers(): Promise<Result> {
  const findings: Finding[] = [];
  const closed = operations.filter((operation) => !isOpen(operation));
  for (const operation of closed) {
    const [url = operation.path] = await urlsOf(operation);
    const others = Object.values(insider).filter((one) => one !== insider[operation.door]);
    for (const visitor of [stranger, ...others]) {
      const { statusCode } = await ask(visitor, await asked(operation, url));
      if (statusCode === 401) continue;
      findings.push({ probe: visitor.name, path: nameOf(operation), what: String(statusCode) });
    }
  }
  return { tried: closed.length, findings, unclear: [] };
}

/** دخل بلا صلاحية: يُمنع قبل أن يُقرأ طلبه */
export async function withoutPermission(): Promise<Result> {
  const findings: Finding[] = [];
  const guarded = operations.filter(
    (operation) => !isOpen(operation) && !FOR_ANYONE.test(nameOf(operation)),
  );
  for (const operation of guarded) {
    const visitor = powerless[operation.door];
    const [url = operation.path] = await urlsOf(operation);
    const { statusCode } = await ask(visitor, await asked(operation, url));
    if (statusCode === 403) continue;
    findings.push({ probe: visitor.name, path: nameOf(operation), what: String(statusCode) });
  }
  return { tried: guarded.length, findings, unclear: [] };
}

/** تعمل مع الفروع كلها، فيفتحها كل موظف. وما يراه فيها من شحنات غيره تسرب */
const SHARED = ["/api/carriers/{id}", "/api/carriers/{id}/statuses", "/api/carriers/{id}/parcels"];

/** كل الصلاحيات في مكان آخر: لا يفتح ما ليس له، ولا يغيّره */
export async function outsiders(): Promise<Result> {
  const findings: Finding[] = [];
  const unclear: string[] = [];
  const numbered = operations.filter(
    (operation) => operation.path.includes("{") && !isOpen(operation),
  );
  for (const operation of numbered) {
    const visitor = outsider[operation.door];
    const target = await reachable(operation);
    if (!target) {
      unclear.push(`${nameOf(operation)}: ليس في الشركة التجريبية منه ما يُفتح`);
      continue;
    }
    const response = await ask(visitor, target);
    const { statusCode } = response;
    const isShared = operation.method === "GET" && SHARED.includes(operation.path);
    if (statusCode < 300 && isShared) {
      for (const what of await leaksIn(response)) {
        findings.push({ probe: visitor.name, path: nameOf(operation), what });
      }
    } else if (statusCode < 300) {
      findings.push({ probe: visitor.name, path: nameOf(operation), what: String(statusCode) });
    } else if (!isDenied(statusCode)) {
      unclear.push(`${nameOf(operation)}: ${statusCode} قبل أن يُعرف هل هو له`);
    }
  }
  return { tried: numbered.length, findings, unclear };
}

/** القراءة تُجرّب على ما يفتحه صاحبه فعلاً، فلا يكون المنع لأن الرقم غير موجود */
async function reachable(operation: Operation): Promise<Asked | null> {
  const urls = await urlsOf(operation);
  if (operation.method !== "GET") return urls[0] ? asked(operation, urls[0]) : null;
  for (const url of urls) {
    const target = await asked(operation, url);
    if ((await ask(insider[operation.door], target)).statusCode < 300) return target;
  }
  return null;
}

/** قوائمه فارغة لأن مكانه فارغ. أي هاتف أو رقم شحنة فيها تسرب */
export async function lists(): Promise<Result> {
  const findings: Finding[] = [];
  const reads = operations.filter(({ method, path }) => method === "GET" && !path.includes("{"));
  for (const operation of reads) {
    const visitor = outsider[operation.door];
    const { url } = await asked(operation, operation.path);
    const plain = await needed(operation);
    for (const one of new Set([url, plain])) {
      const response = await ask(visitor, { method: "GET", url: one });
      const found = response.statusCode < 300 ? await leaksIn(response) : [];
      if (found.length === 0) continue;
      const what = `${found.length} منها ${found.slice(0, 3).join("، ")}`;
      findings.push({ probe: visitor.name, path: one, what });
    }
  }
  return { tried: reads.length, findings, unclear: [] };
}

/** بلا فلاتر، إلا ما لا يُقرأ بدونه */
async function needed({ path, query }: Operation): Promise<string> {
  const required = query.filter((one) => one.required);
  const params = new URLSearchParams();
  for (const { name, schema } of required) {
    params.set(name, String((await idNamed(name)) ?? (await honest(schema, name))));
  }
  return params.size > 0 ? `${path}?${params}` : path;
}

/** أول رقم يراه، ثم يُجرّب عليه */
const AT_MOST = 4;
/**
 * كل دور يعمل ما تسمح به شاشته. 500 تعني أن المسار سمح له والقاعدة منعته، فصلاحية أحدهما
 * ليست صلاحية الآخر
 */
export async function everyRole(): Promise<Result> {
  const findings: Finding[] = [];
  let tried = 0;
  const actions = operations.filter(({ door, path }) => door === "staff" && !LEAVES.test(path));
  for (const worker of await crew()) {
    for (const operation of actions) {
      for (const url of (await urlsOf(operation)).slice(0, AT_MOST)) {
        tried += 1;
        const { statusCode } = await ask(worker, await asked(operation, url));
        if (statusCode === 404) continue;
        if (statusCode >= 500 && statusCode !== 503) {
          const path = nameOf(operation);
          findings.push({ probe: worker.name, path, what: String(statusCode) });
        }
        break;
      }
    }
  }
  return { tried, findings, unclear: [] };
}

const BAD_WORDS = [
  "%00",
  "%ED%A0%80",
  "2147483647",
  "2147483648",
  "-1",
  "constructor",
  "9".repeat(400),
  "%27",
];
/** لا يُسقط السيرفر طلب مهما كان. 500 تعني أننا لم نفحص ما وصل */
export async function hostile(): Promise<Result> {
  const findings: Finding[] = [];
  let tried = 0;
  const found = new Set<string>();
  const send = async (operation: Operation, target: Asked) => {
    tried += 1;
    const { statusCode, body } = await ask(insider[operation.door], target);
    const path = nameOf(operation);
    if (statusCode < 500 || found.has(path)) return;
    found.add(path);
    const sent = `${target.url.slice(0, 120)} ${JSON.stringify(target.payload)?.slice(0, 200) ?? ""}`;
    findings.push({ probe: "طلب مؤذٍ", path, what: `${statusCode} ${body.slice(0, 80)} ${sent}` });
  };
  for (const operation of operations.filter(({ path }) => !LEAVES.test(path))) {
    const { method, path, query, body } = operation;
    const [url = path] = await urlsOf(operation);
    const good = await asked(operation, url);
    for (const word of BAD_WORDS) {
      if (path.includes("{")) {
        await send(operation, { ...good, url: path.replace(/\{\w+\}/g, word) });
      }
      for (const { name } of query)
        await send(operation, { method, url: `${url}?${name}=${word}` });
    }
    if (body)
      for await (const payload of spoiled(body)) await send(operation, { ...good, payload });
  }
  return { tried, findings, unclear: [] };
}
