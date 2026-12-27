/**
 * المساعد الذكي: يفهم كلام التاجر والتذاكر، ويجهز التغيير، ولا ينفذ شيئاً بنفسه.
 * الحدود هنا، وما يتغير منها في شاشة الإعدادات قيمه الأولى هنا أيضاً.
 */
import { toLatinDigits } from "./phone.ts";
import type { TicketTopic } from "./tickets.ts";
import { topicOf } from "./tickets.ts";

/** رسائل الشخص الواحد في اليوم. بعدها يفتح النموذج العادي */
export const ASSISTANT_MESSAGES_A_DAY = 60;
/** بعدها ينتقل التاجر إلى النموذج، ونصه محفوظ فيه */
export const ASSISTANT_ANSWER_SECONDS = 10;
/** المحادثة الساكنة هذه المدة تبدأ بعدها محادثة جديدة */
export const ASSISTANT_CHAT_HOURS = 12;
export const ASSISTANT_CHAT_DAYS = 90;
/** التذكرة التي لم تُقرأ في هذه المدة تبقى للموظف وحده */
export const ASSISTANT_READ_MINUTES = 1;

export const ASSISTANT_COST_CAP_USD = 400;
/** تنبيه الإدارة عند هذه النسبة من الحد الشهري */
export const ASSISTANT_COST_ALERT = 0.8;

/** نوع من الردود يصير تلقائياً إذا وافق الموظفون على هذه النسبة من آخر مئة اقتراح فيه */
export const REPLY_TRIAL = { size: 100, startsAt: 95, stopsBelow: 90 } as const;

/** ما بقي تلقائياً بعد نتيجة جديدة. لا يصير تلقائياً وحده، ويتوقف وحده */
export const staysAutomatic = ({ agreed, total }: { agreed: number; total: number }): boolean =>
  total === 0 || (agreed / total) * 100 >= REPLY_TRIAL.stopsBelow;
export const mayAutomate = ({ agreed, total }: { agreed: number; total: number }): boolean =>
  total >= REPLY_TRIAL.size && (agreed / total) * 100 >= REPLY_TRIAL.startsAt;

/** يرد عليها السيرفر من أول يوم، لأن أرقامها من النظام لا من النموذج */
export const ANSWERED_BY_FACTS = ["where_is", "payout"] as const satisfies readonly TicketTopic[];

/** ما فيه مال أو خسارة أو شخص لا يرد عليه إلا موظف، مهما قال النموذج */
export const needsPerson = (topic: TicketTopic): boolean => topicOf(topic).caseOnly === true;

export const READING_VERDICTS = {
  sent: "أُرسل كما هو",
  edited: "أُرسل بعد تعديله",
  rejected: "لم يناسب",
  automatic: "أرسله المساعد",
} as const;
export type ReadingVerdict = keyof typeof READING_VERDICTS;
export const READING_VERDICT_CODES = Object.keys(READING_VERDICTS) as [
  ReadingVerdict,
  ...ReadingVerdict[],
];

/** شاشة يفتحها التاجر ليكمل بنفسه ما لا يجهزه المساعد */
export const ASSISTANT_SCREENS = {
  amount: "تغيير المبلغ",
  edit: "تعديل الشحنة",
  problem: "عندي مشكلة",
  money: "مالي",
} as const;
export type AssistantScreen = keyof typeof ASSISTANT_SCREENS;
export const ASSISTANT_SCREEN_CODES = Object.keys(ASSISTANT_SCREENS) as [
  AssistantScreen,
  ...AssistantScreen[],
];

const MONEY = "(ال)?(مبلغ|مبالغ|فلوس|مال|مستحق|رصيد|أجر|اجر|خسار|قيم)";
/** لا يصل التاجر من المساعد رابط، ولا كلام عن رمز أو كلمة سر، ولا وعد باسم الشركة */
const UNSAFE = [
  /https?:|www\.|[a-z0-9-]+\.[a-z]{2,}/i,
  /كلمة\s*(ال)?(سر|مرور)|(?<!\p{L})(ال)?(كود|رمز)(ك|ه|ها)?(?!\p{L})/u,
  /(?<!\p{L})[وف]?(س|راح\s+|رح\s+)?ن(عوض|ضمن|دفع\s+لك|سدد\s+لك|حوّ?ل\s+لك)|عوضنا|(?<!\p{L})(وافقنا|وافقت\s+(ال)?(إدارة|ادارة|شركة))/u,
  new RegExp(
    `(?<!\\p{L})(رجعنا|دفعنا|حوّ?لنا|ن(رجّ?ع|دفع|حوّ?ل)|(تم|تمت)\\s+(ال)?(تحويل|دفع|إرجاع|ارجاع|إيداع|ايداع))\\s+(لك\\s+)?${MONEY}`,
    "u",
  ),
];
const THOUSANDS = "[أا]لف|آلاف|الاف";
const MILLIONS = "مليون|ملايين";
/** «25 ألف» تصير 25000، و«مليونين» وأمثالها بلا رقم تبقى كما كُتبت */
const inFull = (text: string): string =>
  toLatinDigits(text)
    .replace(/(?<=\d)[,٬،](?=\d{3})/g, "")
    .replace(
      new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:(${THOUSANDS})|(${MILLIONS}))`, "g"),
      (_, count, thousands) => String(Math.round(Number(count) * (thousands ? 1000 : 1_000_000))),
    );
/** رقم من ثلاث خانات فأكثر */
export const figuresIn = (text: string): string[] => inFull(text).match(/\d{3,}/g) ?? [];
const WRITTEN_AMOUNT = new RegExp(`\\p{L}+\\s+(?:${THOUSANDS}|${MILLIONS})(?!\\p{L})`, "gu");

/** null إذا جاز إرساله. كل رقم فيه جاء من النظام أو كتبه التاجر، وإلا فقد اخترعه النموذج */
export function flawInAnswer(answer: string, known: readonly string[]): string | null {
  if (UNSAFE.some((pattern) => pattern.test(answer))) return "unsafe";
  const said = new Set(known.flatMap(figuresIn));
  const isKnown =
    figuresIn(answer).every((figure) => said.has(figure)) &&
    (inFull(answer).match(WRITTEN_AMOUNT) ?? []).every((amount) =>
      known.some((text) => text.includes(amount)),
    );
  return isKnown ? null : "invented";
}
