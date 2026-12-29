/**
 * ما يخبر به التطبيق صاحبه: ماذا حدث، وماذا يفتح.
 * قليلة عمداً: ما ينتظر منه فعلاً، أو مال، أو يومه. وكل حركة لكل شحنة تبقى في صفحتها.
 * النص يظهر على شاشة هاتف مقفل، فلا اسم زبون فيه ولا هاتف ولا مبلغ.
 */
import { AMOUNT_STATUSES, type AmountKind, type AmountStatus } from "./amounts.ts";
import { CHANGES, type ChangeKind } from "./changes.ts";
import { PICKUP_PARTS, type PickupPart } from "./handovers.ts";

/** ما يُكتب مع كل نوع. تكتبه القاعدة عند تغيّر الصف: انظر 0118 */
export interface NoticeData {
  // للتاجر وموظفيه
  /** الزبون لا يدفع المبلغ المكتوب، والمندوب عنده */
  amount: { kind: AmountKind };
  /** رقم خطأ أو عنوان ناقص. وما يزيد قبل أن يفتحه يُجمع معه */
  fix: { need: "phone" | "address"; count: number };
  /** تغيير طلبه توقف على سؤال */
  answer: { kind: ChangeKind };
  /** عدد ينتظر تأكيده، والمندوب أمامه */
  count: { kind: "pickup" | "return" };
  pickup: { what: "on_way" | "missed"; courierName: string | null };
  ticket: { what: "reply" | "ask" | "solve" };
  payout: { what: "ready" | "paid" | "stopped" };
  compensation: { isApproved: boolean; number: string };
  day: { arrived: number };
  /** إعلان الإدارة، بنصه كما وافقت عليه */
  announcement: { title: string; text: string };
  // للمندوب
  pickup_given: { merchantName: string; day: string; part: PickupPart };
  amount_answer: { status: AmountStatus };
  change: { kind: ChangeKind };
  report_answer: Record<string, never>;
}
export type NoticeKind = keyof NoticeData;

/** أين يذهب من يضغطه. وid رقم ما يفتحه: رقم الشحنة، أو التذكرة، أو الكشف، أو اليوم */
export const NOTICE_TARGETS = [
  "shipment",
  "needs",
  "handover",
  "pickups",
  "ticket",
  "payout",
  "compensation",
  "arrived_today",
  "reports",
  "announcement",
] as const;
type NoticeTarget = (typeof NOTICE_TARGETS)[number];

const TARGET: Record<NoticeKind, NoticeTarget> = {
  amount: "shipment",
  fix: "shipment",
  answer: "shipment",
  count: "handover",
  pickup: "pickups",
  ticket: "ticket",
  payout: "payout",
  compensation: "compensation",
  day: "arrived_today",
  announcement: "announcement",
  pickup_given: "pickups",
  amount_answer: "shipment",
  change: "shipment",
  report_answer: "reports",
};
export const NOTICE_KINDS = Object.keys(TARGET) as [NoticeKind, ...NoticeKind[]];

type Words = { [K in NoticeKind]: (data: NoticeData[K], about: string) => [string, string] };
const WORDS: Words = {
  amount: ({ kind }, number) => [
    kind === "amount" ? "الزبون يريد أن يدفع مبلغاً آخر" : `الزبون يطلب ${ASKS[kind]}`,
    `الطلب ${number}. المندوب عنده ينتظر جوابك`,
  ],
  fix: ({ need, count }, number) =>
    count > 1
      ? ["طلبات تنتظر تصحيحك", `${count} طلبات بهاتف خطأ أو عنوان ناقص`]
      : [
          need === "phone" ? "هاتف الزبون خطأ" : "العنوان ناقص",
          `الطلب ${number}. صحّحه ليعود المندوب إليه`,
        ],
  answer: ({ kind }, number) => ["تغيير طلبته يحتاج جوابك", `الطلب ${number}: ${CHANGES[kind]}`],
  count: ({ kind }) =>
    kind === "pickup"
      ? ["أكّد العدد مع المندوب", "أنهى عدّ طلباتك وينتظر تأكيدك"]
      : ["أكّد استلام رواجعك", "أنهى المندوب عدّها وينتظر تأكيدك"],
  pickup: ({ what, courierName }) =>
    what === "on_way"
      ? ["المندوب في الطريق إليك", courierName ?? "جهّز طلباتك"]
      : ["لم نستلم طلباتك في موعدها", "افتح التسليم لترى السبب والموعد الجديد"],
  ticket: ({ what }) => [
    // «طلبك» عنده ما يرسله إلى زبونه، لا ما كتبه لنا
    { reply: "وصل رد على رسالتك", ask: "نحتاج جوابك لنكمل", solve: "انتهينا مما كتبته لنا" }[what],
    "افتحه لتقرأ ما كتبناه",
  ],
  payout: ({ what }) => [
    {
      ready: "كشفك جاهز للدفع",
      paid: "دُفع كشفك",
      stopped: "توقف كشف كان جاهزاً",
    }[what],
    "افتحه لترى شحناته",
  ],
  compensation: ({ isApproved, number }) => [
    isApproved ? "وافقنا على تعويضك" : "لم نوافق على التعويض",
    `الطلب ${number}`,
  ],
  day: ({ arrived }) => ["ما وصل اليوم", `وصل إلى الزبائن: ${arrived}`],
  announcement: ({ title, text }) => [title, text],
  pickup_given: ({ merchantName, part }) => [
    "استلام جديد عليك",
    `${merchantName}، ${PICKUP_PARTS[part]}`,
  ],
  amount_answer: ({ status }, number) => [AMOUNT_STATUSES[status], `الشحنة ${number}`],
  change: ({ kind }, number) => ["تغيير على شحنة معك", `الشحنة ${number}: ${CHANGES[kind]}`],
  report_answer: () => ["وصل رد على بلاغك", "افتحه لتقرأ الرد"],
};
const ASKS = { partial: "قسماً من طلبه", swap: "تبديل طلبه" } as const;

export interface NoticeText {
  title: string;
  text: string;
  opens: { what: NoticeTarget; id: string };
}
export function noticeText<K extends NoticeKind>(
  kind: K,
  data: NoticeData[K],
  about: string,
): NoticeText {
  const [title, text] = WORDS[kind](data, about);
  const isMany = kind === "fix" && (data as NoticeData["fix"]).count > 1;
  return { title, text, opens: { what: isMany ? "needs" : TARGET[kind], id: about } };
}

export const PUSH_PLATFORMS = ["android", "ios"] as const;
/** ما قبلها يُحذف. ما يدل عليه يبقى في مكانه */
export const NOTICE_DAYS = 60;
