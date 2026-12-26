/**
 * إرسال إلى عنوان كتبه التاجر. العنوان ليس لنا، فقد يشير إلى شبكتنا الداخلية: يُفحص ما وصل من DNS
 * لحظة الاتصال نفسها، لا قبلها، فلا يتغير بين الفحص والإرسال. ولا نتبع تحويلاً إلى عنوان آخر.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const TIMEOUT_MS = 10_000;

const OURS = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  OURS.addSubnet(net, bits, "ipv4");
}
/** العناوين العامة في الإصدار السادس كلها هنا، وفيها ما يحمل عنواناً من الرابع أو للأمثلة */
const PUBLIC_V6 = new BlockList();
PUBLIC_V6.addSubnet("2000::", 3, "ipv6");
const HIDDEN_V6 = new BlockList();
HIDDEN_V6.addSubnet("2001::", 23, "ipv6");
HIDDEN_V6.addSubnet("2001:db8::", 32, "ipv6");
HIDDEN_V6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !OURS.check(address, "ipv4");
  if (family === 6) return PUBLIC_V6.check(address, "ipv6") && !HIDDEN_V6.check(address, "ipv6");
  return false;
}

/** null إذا كان مقبولاً. الاسم نفسه يُفحص عند الاتصال */
export function urlProblem(text: string, allowLocal: boolean): string | null {
  const url = URL.canParse(text) ? new URL(text) : null;
  if (!url) return "العنوان غير صحيح";
  if (allowLocal && url.hostname === "localhost") return null;
  if (url.protocol !== "https:") return "العنوان يبدأ بـ https://";
  if (url.port !== "") return "العنوان بلا رقم منفذ";
  if (url.username !== "" || url.password !== "") return "العنوان بلا اسم مستخدم ولا كلمة سر";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? !isPublicAddress(host) : !host.includes(".")) return "العنوان ليس على الإنترنت";
  return null;
}

class NotPublicError extends Error {}

const publicLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, found: LookupAddress[]) => {
    const [first] = found ?? [];
    if (error || !first) return callback(error ?? new Error("ENOTFOUND"), "", 4);
    if (!found.every(({ address }) => isPublicAddress(address))) {
      return callback(new NotPublicError(), "", 4);
    }
    if (options.all) return callback(null, found);
    callback(null, first.address, first.family);
  });
};

export interface PostResult {
  /** null إذا لم يصل جواب */
  httpStatus: number | null;
  error: string | null;
}

export function safePost(
  target: string,
  body: string,
  headers: Record<string, string>,
  allowLocal: boolean,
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
        method: "POST",
        // اتصال جديد لكل إشعار: المفتوح من قبل قد يغلقه سيرفر التاجر لحظة استعماله، فيفشل بلا سبب
        agent: false,
        ...(!isLocal && { lookup: publicLookup }),
        headers: { ...headers, "Content-Length": Buffer.byteLength(body) },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
      (response) => {
        // الجواب رقمه يكفي. ولا نقرأ ما كتبه، فقد لا ينتهي
        response.destroy();
        const httpStatus = response.statusCode ?? 0;
        const isOk = httpStatus >= 200 && httpStatus < 300;
        resolve({ httpStatus, error: isOk ? null : `أجاب السيرفر ${httpStatus}` });
      },
    );
    request.on("error", (error) => resolve(failed(reasonOf(error))));
    request.end(body);
  });
}

const REASONS: Record<string, string> = {
  ENOTFOUND: "اسم السيرفر غير موجود",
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
