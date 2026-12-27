/**
 * المساعد الذكي: يفهم كلام التاجر والتذاكر، ويجهز التغيير، ولا ينفذ شيئاً بنفسه.
 * الحدود هنا، وما يتغير منها في شاشة الإعدادات قيمه الأولى هنا أيضاً.
 */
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

/** لا يصل التاجر من المساعد رابط، ولا طلب رمز أو كلمة سر */
const UNSAFE = [
  /https?:|www\.|\.(com|net|org|iq|me)\b/i,
  /كلمة\s*(ال)?(سر|مرور)|رمز\s*(ال)?(تحقق|دخول|تأكيد)/,
];
const latin = (text: string): string =>
  text.replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
/** رقم من ثلاث خانات فأكثر، بلا فواصل الآلاف */
const figuresIn = (text: string): string[] =>
  latin(text)
    .replace(/(?<=\d)[,٬،](?=\d{3})/g, "")
    .match(/\d{3,}/g) ?? [];

/** null إذا جاز إرساله. كل رقم فيه جاء من النظام أو كتبه التاجر، وإلا فقد اخترعه النموذج */
export function flawInAnswer(answer: string, known: readonly string[]): string | null {
  if (UNSAFE.some((pattern) => pattern.test(answer))) return "unsafe";
  const said = new Set(known.flatMap(figuresIn));
  return figuresIn(answer).every((figure) => said.has(figure)) ? null : "invented";
}
