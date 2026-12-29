/** من ليس المكان مكانه: فرع آخر، وإقليم آخر، وتاجر آخر، ومن كان هنا ثم توقف */
import { fieldsOf } from "./bodies.ts";
import { absentLike, idNamed, isSecret, isSecretWord, ownNamed, urlsOf } from "./ids.ts";
import { leaksIn, textOf } from "./leaks.ts";
import { type Asked, ask, type Visitor } from "./logins.ts";
import { nameOf, type Operation, operations } from "./paths.ts";
import { emptyBranch, goneAt, insidersAt, outsidersAt } from "./people.ts";
import {
  asked,
  each,
  type Finding,
  isFile,
  isForAnyone,
  isLeaving,
  isOpen,
  needed,
  type Result,
} from "./requests.ts";

/** تعمل مع الفروع كلها، فيفتحها كل موظف. وما يراه فيها من شحنات غيره تسرب */
const SHARED = [
  ...["/api/carriers/{id}", "/api/carriers/{id}/statuses", "/api/carriers/{id}/parcels"],
  // ملف فارغ بعناوين أعمدته، وهو نفسه للجميع
  "/api/openings/templates/{kind}",
];
const isDenied = ({ statusCode, body }: Answer): boolean =>
  [401, 403, 404].includes(statusCode) || body.includes('"not_holder"');

/** كل الصلاحيات في مكان آخر: لا يفتح ما ليس له، ولا يغيّره، ولا يعرف من الرفض شيئاً عنه */
export async function outsiders(): Promise<Result> {
  const findings: Finding[] = [];
  const unclear: string[] = [];
  const numbered = operations.filter(
    (operation) => operation.path.includes("{") && !isOpen(operation),
  );
  await each(numbered, async (operation) => {
    const path = nameOf(operation);
    const target = await reachable(operation);
    if (typeof target === "string") {
      unclear.push(`${path}: ليس في الشركة التجريبية منه ما يُفتح. ${target}`);
      return;
    }
    for (const visitor of outsidersAt[operation.door]) {
      const response = await ask(visitor, target);
      const nothing = async () => ask(visitor, await toNothing(operation, target));
      const { statusCode } = response;
      const isShared = operation.method === "GET" && SHARED.includes(operation.path);
      const leaks = await leaksIn(response);
      for (const what of leaks) findings.push({ probe: visitor.name, path, what });
      if (statusCode < 300 && !isShared) {
        findings.push({ probe: visitor.name, path, what: String(statusCode) });
      } else if (
        statusCode >= 300 &&
        !isDenied(response) &&
        !isRefusal(await nothing(), response)
      ) {
        unclear.push(`${path}: ${statusCode} قبل أن يُعرف هل هو له: ${response.body.slice(0, 160)}`);
      }
    }
  });
  return { tried: numbered.length, findings, unclear };
}

/** الطلب نفسه إلى رقم لا وجود له */
async function toNothing(operation: Operation, target: Asked): Promise<Asked> {
  const [url = operation.path] = await urlsOf(operation);
  const parts = url.split("/");
  const absent = operation.path
    .split("/")
    .map((part, at) => (part.startsWith("{") ? absentLike(parts[at] ?? "") : part))
    .join("/");
  return { ...target, url: absent };
}
type Answer = Awaited<ReturnType<typeof ask>>;
/** أحياناً يكون الرفض «قررت فيها من قبل»، وهو نفسه لما لا وجود له. 422 و503 خطأ في الطلب لا رفض */
const isRefusal = (nothing: Answer, { statusCode, body }: Answer): boolean =>
  ![422, 503].includes(statusCode) && nothing.statusCode === statusCode && nothing.body === body;

/** القراءة تُجرّب على ما يفتحه صاحبه فعلاً، فلا يكون المنع لأن الرقم غير موجود */
async function reachable(operation: Operation): Promise<Asked | string> {
  const urls = await urlsOf(operation);
  const refused = new Set<string>();
  if (operation.method !== "GET" && urls[0]) return asked(operation, urls[0]);
  for (const url of urls) {
    const target = await asked(operation, url);
    for (const visitor of insidersAt[operation.door]) {
      const { statusCode, body } = await ask(visitor, target);
      if (statusCode < 300) return target;
      refused.add(`${statusCode} ${body.slice(0, 90)}`);
    }
  }
  return [...refused].join(" | ");
}

/** الملف من قراءة القائمة نفسها، وكتابته وقراءته أبطأ منها بكثير، فيكفيه زائر واحد */
const visitorsOf = (operation: Operation): Visitor[] =>
  outsidersAt[operation.door].slice(0, isFile(operation) ? 1 : undefined);

/** قوائمه فارغة لأن مكانه فارغ. أي هاتف أو رقم شحنة أو اسم فيها تسرب، ولو كان في الرفض */
export async function lists(): Promise<Result> {
  const findings: Finding[] = [];
  const reads = operations.filter(({ method, path }) => method === "GET" && !path.includes("{"));
  await each(reads, async (operation) => {
    const { url } = await asked(operation, operation.path);
    const plain = await needed(operation);
    for (const visitor of visitorsOf(operation)) {
      for (const one of new Set([url, plain])) {
        const found = await leaksIn(await ask(visitor, { method: "GET", url: one }));
        if (found.length === 0) continue;
        const what = `${found.length} منها ${found.slice(0, 3).join("، ")}`;
        findings.push({ probe: visitor.name, path: one, what });
      }
    }
  });
  return { tried: reads.length, findings, unclear: [] };
}

/** كان المكان مكانه ثم أُوقف أو انتهت تغطيته أو جلسته: لا يُفتح له شيء */
export async function gone(): Promise<Result> {
  const findings: Finding[] = [];
  const guarded = operations.filter(
    (operation) => !isOpen(operation) && !isForAnyone(operation) && !isLeaving(operation),
  );
  await each(guarded, async (operation) => {
    const [url = operation.path] = await urlsOf(operation);
    for (const visitor of goneAt[operation.door]) {
      const { statusCode } = await ask(visitor, await asked(operation, url));
      if (statusCode === 401 || statusCode === 403 || statusCode === 409) continue;
      findings.push({ probe: visitor.name, path: nameOf(operation), what: String(statusCode) });
    }
  });
  return { tried: guarded.length, findings, unclear: [] };
}

/** يختار فرعاً آخر عن قصد: كيس يُرسل إليه، وسعر اتفاق لما يخرج منه */
const TO_OTHERS = ["POST /api/bags toBranchId", "POST /api/agreements originBranchId"];
/** يرجع عدداً ولا يكتب شيئاً، وعدده مما يراه */
const COUNTS = "POST /api/announcements/reach regionId";
/** مكان في جسم الطلب: فرع غيره أو إقليم غيره */
const isPlace = (name: string): boolean => /^(\w*[bB]ranchId|regionId)$/.test(name);
/** اسم الفرع يعرفه الجميع، فلا يُجرّب مع الأسرار. لكن لا أحد يكتب في فرع غيره ولو اختاره */
export async function writes(): Promise<Result> {
  const findings: Finding[] = [];
  let tried = 0;
  const staffs = operations.filter(({ method, door }) => method !== "GET" && door === "staff");
  await each(staffs, async (operation) => {
    for (const place of [...fieldsOf(operation)].filter(isPlace)) {
      const path = `${nameOf(operation)} ${place}`;
      if (path === COUNTS || TO_OTHERS.includes(path)) continue;
      const [url = operation.path] = await urlsOf(operation);
      const target = await asked(operation, url, async (name) => ownNamed(name) ?? idNamed(name));
      const theirs = Number(await idNamed(place));
      const sent = { ...target, payload: placedAt(target.payload, place, theirs) };
      for (const visitor of outsidersAt.staff) {
        tried += 1;
        const { statusCode, body } = await ask(visitor, sent);
        // كتبه في فرعه هو، وأهمل ما أرسله
        const isHis = body.includes(`"branchId":${emptyBranch},`);
        if ((statusCode >= 300 && statusCode < 500) || isHis) continue;
        const what = `${statusCode} ${body.slice(0, 120)}`;
        findings.push({ probe: visitor.name, path, what });
      }
    }
  });
  return { tried, findings, unclear: [] };
}

/** الجسم نفسه وفي هذا الحقل منه، مهما كان داخله، هذا الرقم */
function placedAt(body: unknown, field: string, id: number): unknown {
  if (Array.isArray(body)) return body.map((one) => placedAt(one, field, id));
  if (body === null || typeof body !== "object") return body;
  return Object.fromEntries(
    Object.entries(body).map(([name, one]) => [
      name,
      name === field ? id : placedAt(one, field, id),
    ]),
  );
}

/** حقل فيه رقم شيء: في المسار أو الفلاتر أو جسم الطلب */
interface Place {
  name: string;
  real: string;
  /** المسار وفيه هذا الرقم في موضعه */
  url: (id: string) => string;
}
/**
 * رمز يُقرأ من ملصق طرد في يده. نقول له «شحنة فرع كربلاء» ليرجعه إلى مكانه، ولا نقول لمن هي. وما
 * في الجواب من أسماء وهواتف تسرب كغيره
 */
const IN_HAND = "code";

/**
 * الرقم الذي لغيره والرقم الذي لا وجود له جوابهما واحد. إذا اختلفا فمن جرّب الأرقام عرف ما عند
 * غيره: كم عندهم، ومتى زاد، وأحياناً اسمه
 */
export async function existence(): Promise<Result> {
  const findings: Finding[] = [];
  let tried = 0;
  const closed = operations.filter((operation) => !isOpen(operation) && !isLeaving(operation));
  await each(closed, async (operation) => {
    for (const place of await placesOf(operation)) {
      for (const visitor of visitorsOf(operation)) {
        tried += 2;
        const found = await compared(operation, place, visitor);
        const path = `${nameOf(operation)} ${place.name}`;
        for (const what of found) findings.push({ probe: visitor.name, path, what });
      }
    }
  });
  return { tried, findings, unclear: [] };
}

async function compared(operation: Operation, place: Place, visitor: Visitor): Promise<string[]> {
  // فلتر واحد في كل مرة، فلا يُخفي أحدها ما يكشفه الآخر
  const plain = {
    ...operation,
    query: operation.query.filter((one) => one.required && one.name !== place.name),
  };
  const answer = async (id: string) => {
    const pick = async (name: string) => {
      if (name === place.name) return id;
      return ownNamed(name) ?? (isSecret(name) ? null : idNamed(name));
    };
    const response = await ask(visitor, await asked(plain, place.url(id), pick));
    const said = `${response.statusCode} ${plainOf(await textOf(response), id)}`;
    return { response, said };
  };
  const real = await answer(place.real);
  const none = await answer(absentLike(place.real));
  const leaks = (await leaksIn(real.response)).filter((word) => word !== place.real);
  // جلسة انتهت أثناء الفحص تجعل كل جوابين متشابهين
  if (real.response.statusCode === 401) return [`${visitor.name} خرج من حسابه`];
  if (real.said === none.said || place.name === IN_HAND) return leaks;
  const at = Math.max(0, [...real.said].findIndex((letter, i) => letter !== none.said[i]) - 40);
  return [...leaks, `${real.said.slice(at, at + 160)} ≠ ${none.said.slice(at, at + 160)}`];
}

/** ما يختلف بين جوابين متشابهين: الرقم المطلوب نفسه، والوقت، ورقم الملف الجديد */
const plainOf = (body: string, id: string): string =>
  body
    .replace(new RegExp(`(?<=[:["/ ])${id}(?=[,}\\]"/?])`, "g"), "#")
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z|\d\d?:\d\d/g, "@")
    .replace(/"fileId":\d+|00000000-0000-4000-8000-\d{12}/g, "");

async function placesOf(operation: Operation): Promise<Place[]> {
  const { path, query } = operation;
  const [whole = path] = await urlsOf(operation);
  const parts = whole.split("/");
  const places: Place[] = [];
  for (const [at, part] of path.split("/").entries()) {
    const before = path.split("/")[at - 1] ?? "";
    const real = parts[at];
    if (!part.startsWith("{") || !real || real === part || !isSecretWord(before)) continue;
    places.push({ name: part, real, url: (id) => parts.with(at, id).join("/") });
  }
  const add = async (name: string, url: (id: string) => string) => {
    const real = isSecret(name) ? await idNamed(name) : undefined;
    if (real) places.push({ name, real, url });
  };
  for (const { name } of query) await add(name, (id) => `${whole}?${name}=${id}`);
  for (const name of fieldsOf(operation)) await add(name, () => whole);
  return places;
}
