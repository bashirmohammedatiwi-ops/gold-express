import { z } from "zod";
import { pushAccount } from "./lib/fcm.ts";

const secretKey = z
  .string()
  .transform((v) => Buffer.from(v, "base64"))
  .refine((v) => v.length === 32, "must be 32 bytes in base64");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("production"),
  DATABASE_URL: z.string().min(1),
  SECRETS_KEY: secretKey,
  /** المفتاح السابق أثناء التبديل فقط: يفتح الأسرار القديمة، ولا يشفر به شيء جديد */
  SECRETS_KEY_OLD: secretKey.optional(),
  /** اتصالات القاعدة لكل سيرفر. مجموعها مع عدد السيرفرات يبقى تحت حد القاعدة */
  DB_POOL_SIZE: z.coerce.number().int().min(1).max(200).default(20),
  WEB_ORIGIN: z.url().transform((v) => new URL(v).origin),
  /** عنوان تطبيق التاجر في المتصفح. فارغ يعني أنه على الهاتف فقط */
  MERCHANT_ORIGIN: z
    .url()
    .transform((v) => new URL(v).origin)
    .optional(),
  /** عنوان بوابة التاجر على الحاسوب. فارغ يعني أنها مغلقة */
  PORTAL_ORIGIN: z
    .url()
    .transform((v) => new URL(v).origin)
    .optional(),
  /** عنوان بوابة شركات التوصيل. فارغ يعني أنها مغلقة */
  CARRIERS_ORIGIN: z
    .url()
    .transform((v) => new URL(v).origin)
    .optional(),
  /** عنوان تطبيق المندوب في المتصفح. فارغ يعني أنه على الهاتف فقط */
  COURIER_ORIGIN: z
    .url()
    .transform((v) => new URL(v).origin)
    .optional(),
  /** عنوان واجهة الربط كما يكتبه مبرمج التاجر. فارغ يعني أنها على عنوان النظام نفسه */
  API_ORIGIN: z
    .url()
    .transform((v) => new URL(v).origin)
    .optional(),
  PORT: z.coerce.number().int().default(4000),
  HOST: z.string().default("127.0.0.1"),
  /** ملفات تنتظر أصحابها. مجلد واحد تشترك به السيرفرات */
  FILES_DIR: z.string().min(1).default("data/files"),
  /** صور البلاغات. تشترك به السيرفرات، ويدخل في النسخ الاحتياطي */
  PHOTOS_DIR: z.string().min(1).default("data/photos"),
  /** مخزن خارجي بدل المجلدين، يفهم S3: عنوانه ومعه اسم المخزن */
  BUCKET_URL: z
    .url({ protocol: /^https?$/ })
    .transform((v) => v.replace(/\/+$/, ""))
    .optional(),
  /** auto لـR2. غيره يطلب اسم منطقته */
  BUCKET_REGION: z.string().min(1).default("auto"),
  BUCKET_KEY_ID: z.string().min(1).optional(),
  BUCKET_KEY: z.string().min(1).optional(),
  /** ينفذ مهام الخلفية. سيرفر واحد يكفي، ومن يخدم الشاشات يعطيه false عند الضغط */
  BACKGROUND: z.stringbool().default(true),
  /** من يوصل رموزنا إلى الهواتف. print للتجربة فقط: تُطبع في سجل السيرفر */
  MESSAGES: z.enum(["off", "print", "otpiq"]).default("off"),
  MESSAGES_KEY: z.string().min(1).optional(),
  /** off: تطبيقا الهاتف بلا رمز من رسالة ولا من تطبيق المصادقة. كلمة السر تؤكد، والجهاز الجديد يوافق عليه صاحبه أو مديره */
  SIGN_IN_CODES: z.enum(["on", "off"]).default("on"),
  /** اسم المرسل المسجل عند شركات الهاتف */
  MESSAGES_SENDER: z.string().min(1).max(11).optional(),
  /** التنبيه على هاتف التاجر والمندوب والتطبيق مغلق. مطفأ حتى يُفتح حساب Firebase */
  PUSH: z.enum(["off", "print", "fcm"]).default("off"),
  /** ملف حساب Firebase كاملاً بصيغة base64 */
  PUSH_KEY: pushAccount.optional(),
  /** ما يعمل به المساعد الذكي. rehearsal قواعد ثابتة للتدريب، وclaude يحتاج مفتاحه */
  ASSISTANT: z.enum(["off", "rehearsal", "claude"]).default("off"),
  ASSISTANT_KEY: z.string().min(1).optional(),
  /** للتجربة فقط: يقبل إرسال الإشعارات إلى http://localhost */
  WEBHOOKS_LOCAL: z.stringbool().default(false),
  /** أقدم نسخة من تطبيقي الهاتف ما زالت مقبولة. ما قبلها يقف حتى يُحدَّث */
  APP_OLDEST: z.coerce.number().int().min(1).default(1),
  /** أحدث نسخة. من عنده أقدم منها يرى شريطاً ولا يقف */
  APP_NEWEST: z.coerce.number().int().min(1).default(1),
  /** صفحة تنزيل التطبيقين. فارغ يعني أن الفرع يعطي النسخة بيده */
  APP_URL: z.url({ protocol: /^https$/ }).optional(),
  /** نسخة التدريب: لا تعمل إلا على قاعدة تدريب، ورسائلها تظهر على الشاشة ولا تُرسل */
  TRAINING: z.stringbool().default(false),
  /** عنوان الوكيل العكسي وحده. فارغ يعني أن ترويسة X-Forwarded-For تُهمل */
  TRUST_PROXY: z.string().default(""),
});

export type Config = Omit<z.infer<typeof schema>, "SECRETS_KEY" | "SECRETS_KEY_OLD"> & {
  /** الأول للتشفير، وكلها لفك التشفير أثناء تبديل المفتاح */
  SECRETS_KEYS: [Buffer, ...Buffer[]];
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Compose يعطي ما تُرك فارغاً في ملف الإعداد نصاً فارغاً
  const written = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  const parsed = schema.safeParse(written);
  if (!parsed.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const { WEB_ORIGIN, PORTAL_ORIGIN, CARRIERS_ORIGIN } = parsed.data;
  if (PORTAL_ORIGIN === WEB_ORIGIN) {
    throw new Error("PORTAL_ORIGIN must differ from WEB_ORIGIN: cookies are kept apart by host");
  }
  if (CARRIERS_ORIGIN && [WEB_ORIGIN, PORTAL_ORIGIN].includes(CARRIERS_ORIGIN)) {
    throw new Error("CARRIERS_ORIGIN must be a host of its own: cookies are kept apart by host");
  }
  if (parsed.data.NODE_ENV === "production" && parsed.data.MESSAGES === "print") {
    throw new Error("MESSAGES=print writes sign-in codes to the log. Never use it in production");
  }
  if (parsed.data.NODE_ENV === "production" && parsed.data.PUSH === "print") {
    throw new Error("PUSH=print writes customer names and amounts to the log. Use fcm or off");
  }
  if (parsed.data.MESSAGES === "otpiq" && !parsed.data.MESSAGES_KEY) {
    throw new Error("MESSAGES=otpiq needs MESSAGES_KEY");
  }
  if (parsed.data.PUSH === "fcm" && !parsed.data.PUSH_KEY) {
    throw new Error("PUSH=fcm needs PUSH_KEY");
  }
  if (parsed.data.NODE_ENV === "production" && parsed.data.WEBHOOKS_LOCAL) {
    throw new Error("WEBHOOKS_LOCAL lets a merchant's webhook reach our own network");
  }
  const { BUCKET_URL, BUCKET_KEY_ID, BUCKET_KEY } = parsed.data;
  const bucket = [BUCKET_URL, BUCKET_KEY_ID, BUCKET_KEY].filter(Boolean);
  if (bucket.length > 0 && bucket.length < 3) {
    throw new Error("BUCKET_URL, BUCKET_KEY_ID and BUCKET_KEY go together");
  }
  if (parsed.data.NODE_ENV === "production" && BUCKET_URL?.startsWith("http:")) {
    throw new Error("BUCKET_URL must be https: customers' photos travel through it");
  }
  if (parsed.data.TRAINING && BUCKET_URL) {
    throw new Error("The training copy empties its folders every night. It never uses a bucket");
  }
  if (parsed.data.ASSISTANT === "claude" && !parsed.data.ASSISTANT_KEY) {
    throw new Error("ASSISTANT=claude needs ASSISTANT_KEY");
  }
  if (parsed.data.TRAINING && parsed.data.ASSISTANT === "claude") {
    throw new Error("The training copy never calls a paid provider. Use ASSISTANT=rehearsal");
  }
  if (
    parsed.data.NODE_ENV === "production" &&
    parsed.data.ASSISTANT === "rehearsal" &&
    !parsed.data.TRAINING
  ) {
    throw new Error(
      "ASSISTANT=rehearsal answers from fixed rules. Never use it with real merchants",
    );
  }
  const { SECRETS_KEY, SECRETS_KEY_OLD, ...config } = parsed.data;
  return {
    ...config,
    SECRETS_KEYS: SECRETS_KEY_OLD ? [SECRETS_KEY, SECRETS_KEY_OLD] : [SECRETS_KEY],
  };
}
