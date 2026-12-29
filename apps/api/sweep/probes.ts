/** محاولات على كل مسار مهما كان من فيه. ما لا يُمنع كما يجب يعود باسمه. ومن ليس المكان مكانه في scope.ts */
import { GUARDED } from "../src/lib/errors.ts";
import { spoiled } from "./bodies.ts";
import { urlsOf } from "./ids.ts";
import { type Asked, ask } from "./logins.ts";
import { nameOf, type Operation, operations } from "./paths.ts";
import { crew, insider, powerless, stranger } from "./people.ts";
import {
  asked,
  each,
  type Finding,
  isFile,
  isForAnyone,
  isLeaving,
  isOpen,
  type Result,
} from "./requests.ts";

/** الشريك تاجر عندنا أيضاً: له تطبيق التاجر كله ببوابة وجلسة واحدة، وصفحات الشريك زيادة عليه */
const isSameDoor = (one: Operation["door"], other: Operation["door"]): boolean =>
  one === other || [one, other].every((door) => door === "merchant" || door === "partner");

/** لا جواب بلا دخول، ولا بدخول من باب آخر */
export async function strangers(): Promise<Result> {
  const findings: Finding[] = [];
  const closed = operations.filter((operation) => !isOpen(operation));
  await each(closed, async (operation) => {
    const [url = operation.path] = await urlsOf(operation);
    const others = Object.entries(insider)
      .filter(([door]) => !isSameDoor(door as Operation["door"], operation.door))
      .map(([, { again: _, ...visitor }]) => visitor);
    for (const visitor of [stranger, ...others]) {
      const { statusCode } = await ask(visitor, await asked(operation, url));
      if (statusCode === 401) continue;
      findings.push({ probe: visitor.name, path: nameOf(operation), what: String(statusCode) });
    }
  });
  return { tried: closed.length, findings, unclear: [] };
}

/** دخل بلا صلاحية: يُمنع قبل أن يُقرأ طلبه */
export async function withoutPermission(): Promise<Result> {
  const findings: Finding[] = [];
  const guarded = operations.filter((operation) => !isOpen(operation) && !isForAnyone(operation));
  await each(guarded, async (operation) => {
    const visitor = powerless[operation.door];
    const [url = operation.path] = await urlsOf(operation);
    const { statusCode } = await ask(visitor, await asked(operation, url));
    if (statusCode === 403) return;
    findings.push({ probe: visitor.name, path: nameOf(operation), what: String(statusCode) });
  });
  return { tried: guarded.length, findings, unclear: [] };
}

/** حسابه هو، وصفحة الزبون التي تُفتح برمزها لمن كان */
const isMine = (operation: Operation) => isForAnyone(operation) || isOpen(operation);

/** أول رقم يراه، ثم يُجرّب عليه */
const AT_MOST = 4;
/** كتابة الملف أبطأ من قراءة قائمته عشر مرات، ودوران فتحاه يكفيان ليُعرف أنه يُكتب */
const FILES_AT_MOST = 2;
/**
 * كل دور يعمل ما تسمح به شاشته. إذا سمح له المسار ومنعته القاعدة فصلاحية أحدهما ليست صلاحية الآخر. ومن دوره اطلاع فقط لا يغيّر شيئاً
 */
export async function everyRole(): Promise<Result> {
  const findings: Finding[] = [];
  let tried = 0;
  const actions = operations.filter((one) => one.door === "staff" && !isLeaving(one));
  const written = new Map<Operation, number>();
  for (const worker of await crew()) {
    await each(actions, async (operation) => {
      const times = written.get(operation) ?? 0;
      if (times >= FILES_AT_MOST) return;
      for (const url of (await urlsOf(operation)).slice(0, AT_MOST)) {
        tried += 1;
        const { statusCode, body } = await ask(worker, await asked(operation, url));
        if (statusCode === 404) continue;
        if (statusCode < 300 && isFile(operation)) written.set(operation, times + 1);
        const isBroken = statusCode >= 500 && statusCode !== 503;
        const isMismatch = body.includes(`"${GUARDED}"`);
        const isWrite = operation.method !== "GET" && statusCode < 300;
        if (isBroken || isMismatch || (isWrite && worker.onlyReads && !isMine(operation))) {
          const path = nameOf(operation);
          findings.push({ probe: worker.name, path, what: String(statusCode) });
        }
        break;
      }
    });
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
    // من خرج من حسابه لا يصل طلبه إلى ما نفحصه، فيبدو كل شيء سليماً
    const isOut = statusCode === 401 && !isOpen(operation);
    // 503 لمساعد غير مفعّل
    const isBroken = statusCode >= 500 && statusCode !== 503;
    if (!(isBroken || isOut) || found.has(path)) return;
    found.add(path);
    const sent = `${target.url.slice(0, 120)} ${JSON.stringify(target.payload)?.slice(0, 200) ?? ""}`;
    findings.push({ probe: "طلب مؤذٍ", path, what: `${statusCode} ${body.slice(0, 80)} ${sent}` });
  };
  await each(
    operations.filter((one) => !isLeaving(one)),
    async (operation) => {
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
        for await (const payload of spoiled(operation)) await send(operation, { ...good, payload });
    },
  );
  return { tried, findings, unclear: [] };
}
