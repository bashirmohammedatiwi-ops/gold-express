/**
 * إرسال إلى عنوان كتبه التاجر. العنوان ليس لنا، فقد يشير إلى شبكتنا الداخلية: يُفحص ما وصل من DNS
 * لحظة الاتصال نفسها، لا قبلها، فلا يتغير بين الفحص والإرسال. ولا نتبع تحويلاً إلى عنوان آخر.
 */
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { isPublicAddress, NotPublicError, publicLookup } from "./public-lookup.ts";

const TIMEOUT_MS = 10_000;

/** null إذا كان مقبولاً. الاسم نفسه يُفحص عند الاتصال */
export function urlProblem(text: string, allowLocal: boolean): string | null {
  const url = URL.canParse(text) ? new URL(text) : null;
  if (!url) return "العنوان غير صحيح";
  if (allowLocal && url.hostname === "localhost") return null;
  if (url.protocol !== "https:") return "العنوان يبدأ بـ \u2066https://\u2069";
  if (url.port !== "") return "العنوان بلا رقم منفذ";
  if (url.username !== "" || url.password !== "") return "العنوان بلا اسم مستخدم ولا كلمة سر";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? !isPublicAddress(host) : !host.includes(".")) return "العنوان ليس على الإنترنت";
  return null;
}

export interface PostResult {
  /** null إذا لم يصل جواب */
  httpStatus: number | null;
  error: string | null;
}
type JsonResult = PostResult & {
  /** null إذا لم يكن الجواب JSON، أو كان أطول مما نقرأ */
  json: unknown;
};
interface Call {
  method: "GET" | "POST";
  headers: Record<string, string>;
  body?: object | undefined;
  allowLocal: boolean;
}
/** صفحة أخبار كاملة أصغر منه بكثير. وما زاد لا يُقرأ، فلا يملأ أحد ذاكرتنا */
const MOST_READ = 1_000_000;

/** إشعار إلى عنوان كتبه التاجر */
export const safePost = (
  target: string,
  body: string,
  headers: Record<string, string>,
  allowLocal: boolean,
): Promise<PostResult> =>
  call(target, { method: "POST", headers, allowLocal }, body, (response, done) => {
    // الجواب رقمه يكفي. ولا نقرأ ما كتبه، فقد لا ينتهي
    response.destroy();
    done(resultOf(response));
  });

/** طلب إلى نظام شركة، ونقرأ جوابه */
export async function safeJson(target: string, { body, ...rest }: Call): Promise<JsonResult> {
  const headers = {
    ...rest.headers,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  let text = "";
  const result = await call(
    target,
    { ...rest, headers },
    body ? JSON.stringify(body) : "",
    (response, done) => {
      response.setEncoding("utf8");
      response.on("data", (part: string) => {
        text += part;
        if (text.length > MOST_READ) response.destroy(new Error("too long"));
      });
      response.on("end", () => done(resultOf(response)));
      response.on("error", (error) => done({ httpStatus: null, error: reasonOf(error) }));
    },
  );
  try {
    return { ...result, json: JSON.parse(text) as unknown };
  } catch {
    return { ...result, json: null };
  }
}

function resultOf({ statusCode: httpStatus = 0 }: IncomingMessage): PostResult {
  const isOk = httpStatus >= 200 && httpStatus < 300;
  return { httpStatus, error: isOk ? null : `أجاب السيرفر ${httpStatus}` };
}

function call(
  target: string,
  { method, headers, allowLocal }: Omit<Call, "body">,
  body: string,
  read: (response: IncomingMessage, done: (result: PostResult) => void) => void,
): Promise<PostResult> {
  const failed = (error: string): PostResult => ({ httpStatus: null, error });
  // تغيّر الإعداد أو القاعدة بعد حفظ العنوان
  const problem = urlProblem(target, allowLocal);
  if (problem) return Promise.resolve(failed(problem));
  const url = new URL(target);
  const isLocal = url.hostname === "localhost";
  return new Promise((resolve) => {
    const request = (url.protocol === "http:" ? http : https).request(
      url,
      {
        method,
        // اتصال جديد لكل إشعار: المفتوح من قبل قد يغلقه سيرفر التاجر لحظة استعماله، فيفشل بلا سبب
        agent: false,
        ...(!isLocal && { lookup: publicLookup }),
        headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      (response) => read(response, resolve),
    );
    request.on("error", (error) => resolve(failed(reasonOf(error))));
    request.end(body);
  });
}

const REASONS: Record<string, string> = {
  ENOTFOUND: "اسم السيرفر غير موجود",
  ENODATA: "اسم السيرفر غير موجود",
  ETIMEOUT: "خادم أسماء الموقع لا يجيب",
  ESERVFAIL: "خادم أسماء الموقع لا يجيب",
  ECONNREFUSED: "السيرفر لا يستقبل الاتصال",
  ECONNRESET: "قطع السيرفر الاتصال",
  ABORT_ERR: "لم يجب السيرفر خلال 10 ثوانٍ",
  CERT_HAS_EXPIRED: "انتهت شهادة الموقع",
  ERR_TLS_CERT_ALTNAME_INVALID: "شهادة الموقع لاسم آخر",
};
function reasonOf(error: NodeJS.ErrnoException): string {
  if (error instanceof NotPublicError) return "العنوان ليس على الإنترنت";
  const isLate = error.name === "TimeoutError" || error.name === "AbortError";
  return REASONS[isLate ? "ABORT_ERR" : (error.code ?? "")] ?? "تعذر الاتصال بالسيرفر";
}
