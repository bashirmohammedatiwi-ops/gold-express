/**
 * ما يُكتب في سجل السيرفر. يقرؤه من يصلح العطل، ويُنسخ ويبقى، فلا يدخله هاتف زبون ولا اسمه ولا رمز
 * دخول. يكفي لفهم العطل: المسار، ونوع الخطأ، والقيد الذي رفضته القاعدة.
 */
import type { FastifyRequest, FastifyServerOptions } from "fastify";

/** روابط يكفي حملها للدخول: صفحة الزبون واستقبال الطلبات. رمزها لا يُكتب في سجل */
export const hideTokens = (url: string): string => url.replace(/\/(in|track)\/[^/?]+/, "/$1/…");

/** أرقام وتواريخ واختيارات. ما عداها كلام كتبه أحد: اسم أو هاتف أو عنوان */
const PLAIN = /^(true|false|\d{1,6}|[\da-f-]{36}|\d{4}-\d\d(-\d\d)?|[a-z_]{1,30})$/;
const TYPED = new Set(["q", "search", "phone", "name", "code"]);
export function hideValues(url: string): string {
  const [path = "", search] = hideTokens(url).split("?", 2);
  if (search === undefined) return path;
  const shown = [...new URLSearchParams(search)].map(
    ([name, value]) => `${name}=${!TYPED.has(name) && PLAIN.test(value) ? value : "…"}`,
  );
  return `${path}?${shown.join("&")}`;
}

const PHONE = /(?:\+?964|0)?7\d{9}/g;
/** Drizzle يكتب بعد الاستعلام كل قيمة أُرسلت معه */
const PARAMS = /\nparams: [\s\S]*?(?=\n {4}at |$)/;
const withoutValues = (text: string): string => text.replace(PARAMS, "").replace(PHONE, "…");
/** أخطاء القيم عند PostgreSQL تبدأ بـ 22، ونصها يقتبس القيمة نفسها */
const withoutQuoted = (text: string): string => withoutValues(text).replace(/"[^"]*"/g, '"…"');

interface Logged {
  type: string;
  message: string;
  stack: string;
  /** من PostgreSQL. تفصيله detail فيه القيمة نفسها، فلا يُكتب */
  code: unknown;
  constraint: unknown;
  table: unknown;
  cause: Logged | undefined;
  [field: string]: unknown;
}
const MOST_CAUSES = 4;
export function safeError(error: unknown, depth = 0): Logged {
  const known = error instanceof Error ? error : new Error(String(error));
  const { cause } = known;
  const { code, constraint, table } = known as Error &
    Partial<Record<"code" | "constraint" | "table", unknown>>;
  const clean = String(code).startsWith("22") ? withoutQuoted : withoutValues;
  return {
    type: known.name,
    message: clean(known.message),
    stack: clean(known.stack ?? ""),
    ...{ code, constraint, table },
    cause: cause && depth < MOST_CAUSES ? safeError(cause, depth + 1) : undefined,
  };
}

type Logging = Exclude<NonNullable<FastifyServerOptions["logger"]>, boolean>;
export const LOGGING: Logging = {
  redact: ["req.headers.cookie", "req.headers.authorization"],
  serializers: {
    req: ({ method, url, ip }: FastifyRequest) => ({
      ...{ method, url: hideValues(url), remoteAddress: ip },
    }),
    err: (error: unknown) => safeError(error),
  },
  hooks: {
    /** بلا عنوان للسطر يكتب pino نص الخطأ كما هو */
    logMethod(args, write) {
      const [error] = args as unknown[];
      const isBare = args.length === 1 && error instanceof Error;
      write.apply(this, isBare ? [error, safeError(error).message] : args);
    },
  },
};
