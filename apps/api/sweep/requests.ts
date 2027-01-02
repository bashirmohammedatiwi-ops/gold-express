/** كيف يُكتب الطلب إلى مسار، وأي المسارات مفتوح عمداً */
import { bodyOf, honest, type Pick } from "./bodies.ts";
import { fileFor } from "./files.ts";
import { idNamed } from "./ids.ts";
import type { Asked } from "./logins.ts";
import { nameOf, type Operation } from "./paths.ts";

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
export const isOpen = (operation: Operation) =>
  OPEN.test(nameOf(operation)) || nameOf(operation) === PROVES_ITSELF;
/** لكل من دخل ولو بلا صلاحية: حسابه وكلمة سره وأجهزته، ومكان عمله، وتنبيهاته، وملفات نزّلها، وإجراء يخصه هو، وأسماء الأسباب */
const FOR_ANYONE =
  /^(\w+ \/api\/carrier-app\/(me$|home$|parcels)|GET \/api\/reasons$|\w+ \/api\/(auth\/|merchant-app\/((me|place|own-password|invites\/accept|push-device)$|new-devices|notices)|export-files|my-charges$|charges\/\{|exports\/charge$))/;
export const isForAnyone = (operation: Operation) => FOR_ANYONE.test(nameOf(operation));
export const isFile = ({ path }: Operation) => path.startsWith("/api/exports/");
export const isLeaving = ({ path }: Operation) => /\/log-?out$/.test(path);

export async function asked(
  operation: Operation,
  url: string,
  pick: Pick = idNamed,
): Promise<Asked> {
  const { method, query, body } = operation;
  const params = new URLSearchParams();
  for (const { name, required, schema } of query) {
    const value = (await pick(name)) ?? (required ? await honest(schema, name, pick) : undefined);
    if (value !== undefined && value !== null) params.set(name, String(value));
  }
  const search = params.size > 0 ? `${url.includes("?") ? "&" : "?"}${params}` : "";
  const target = { method, url: `${url}${search}` };
  const file = fileFor(operation);
  if (file) return { ...target, file };
  return { ...target, ...(body && { payload: await bodyOf(operation, pick) }) };
}

/** بلا فلاتر، إلا ما لا يُقرأ بدونه */
export async function needed({ path, query }: Operation): Promise<string> {
  const params = new URLSearchParams();
  for (const { name, schema } of query.filter((one) => one.required)) {
    params.set(name, String((await idNamed(name)) ?? (await honest(schema, name))));
  }
  return params.size > 0 ? `${path}?${params}` : path;
}

/**
 * القراءة ستة معاً، والكتابة واحداً بعد واحد بترتيب ثابت: ما يكتبه طلب قد يغيّر جواب الذي بعده،
 * فيجد التشغيل الثاني غير ما وجده الأول
 */
export async function each(
  operations: readonly Operation[],
  run: (operation: Operation) => Promise<void>,
): Promise<void> {
  const reads = operations.filter(({ method }) => method === "GET").values();
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (const operation of reads) await run(operation);
    }),
  );
  for (const operation of operations) if (operation.method !== "GET") await run(operation);
}
