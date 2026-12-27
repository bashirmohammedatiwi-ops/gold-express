/**
 * الدعم: كل طلب من تاجر أو زبون تذكرة، لها موضوع وأولوية ومهلة.
 * موضوع جديد سطر هنا وحده. ما فيه خسارة أو مال أو شخص لا يُحل بالتذكرة، ويصير قضية.
 */
import { literal } from "./arabic-text.ts";
import type { Allowance } from "./deadlines.ts";
import type { CaseKind } from "./problems.ts";

export const TICKET_CHANNELS = {
  phone: "مكالمة",
  app: "تطبيق التاجر",
  portal: "بوابة التاجر",
  customer_page: "صفحة الزبون",
  system: "النظام",
} as const;
export type TicketChannel = keyof typeof TICKET_CHANNELS;
export const TICKET_CHANNEL_CODES = Object.keys(TICKET_CHANNELS) as [
  TicketChannel,
  ...TicketChannel[],
];

export const TICKET_ASKERS = { merchant: "التاجر", customer: "الزبون" } as const;
export type TicketAsker = keyof typeof TICKET_ASKERS;
export const TICKET_ASKER_CODES = Object.keys(TICKET_ASKERS) as [TicketAsker, ...TicketAsker[]];

interface Priority {
  label: string;
  /** أول رد */
  respond: Allowance;
  solve: Allowance;
}
/** من الأدنى إلى الأعلى. الطارئ لا يوقفه انتهاء الدوام */
export const TICKET_PRIORITIES = {
  normal: {
    label: "عادي",
    respond: { clock: "work", minutes: 240 },
    solve: { clock: "days", days: 2 },
  },
  high: {
    label: "عالٍ",
    respond: { clock: "work", minutes: 60 },
    solve: { clock: "days", days: 1 },
  },
  urgent: {
    label: "عاجل",
    respond: { clock: "work", minutes: 15 },
    solve: { clock: "work", minutes: 120 },
  },
  emergency: {
    label: "طارئ",
    respond: { clock: "always", hours: 5 / 60 },
    solve: { clock: "always", hours: 1 },
  },
} as const satisfies Record<string, Priority>;
export type TicketPriority = keyof typeof TICKET_PRIORITIES;
export const TICKET_PRIORITY_CODES = Object.keys(TICKET_PRIORITIES) as [
  TicketPriority,
  ...TicketPriority[],
];
export const isAbove = (one: TicketPriority, other: TicketPriority): boolean =>
  TICKET_PRIORITY_CODES.indexOf(one) > TICKET_PRIORITY_CODES.indexOf(other);

interface Topic {
  label: string;
  priority: TicketPriority;
  /** لا يُفهم الطلب بلا رقمها */
  needsShipment?: true;
  /** أنواع القضايا التي قد يصير إليها */
  cases: readonly CaseKind[];
  /** لا يُجاب عنه قبل أن تُفتح قضيته */
  caseOnly?: true;
}
export const TICKET_TOPICS = {
  where_is: {
    label: "أين الشحنة ومتى تصل",
    priority: "normal",
    needsShipment: true,
    cases: ["no_movement"],
  },
  courier_waiting: {
    label: "المندوب عند الزبون الآن",
    priority: "urgent",
    needsShipment: true,
    cases: ["opened_against_rule", "false_failure"],
  },
  approval: { label: "موافقة معلقة", priority: "urgent", cases: ["other"] },
  change: {
    label: "تغيير في شحنة",
    priority: "normal",
    needsShipment: true,
    cases: ["undeclared_size"],
  },
  pickup: { label: "موعد استلام الشحنات", priority: "normal", cases: ["pickup_missed"] },
  payout: { label: "متى يُدفع لي", priority: "normal", cases: ["wrong_payout"] },
  statement: {
    label: "سؤال عن سطر في الكشف",
    priority: "normal",
    cases: ["statement_dispute", "wrong_fee"],
  },
  return: {
    label: "راجع أو إرجاع بعد التسليم",
    priority: "normal",
    needsShipment: true,
    cases: ["late_return", "return_request", "return_damaged"],
  },
  lost: {
    label: "شحنة ضائعة أو لم تصل صاحبها",
    priority: "high",
    needsShipment: true,
    cases: ["denied_delivery", "wrong_person", "no_movement"],
    caseOnly: true,
  },
  damaged: {
    label: "شحنة تالفة أو ناقصة",
    priority: "high",
    needsShipment: true,
    cases: ["damaged_at_door", "damaged", "opened_parcel", "wrong_content", "return_damaged"],
    caseOnly: true,
  },
  money: {
    label: "خلاف على مبلغ",
    priority: "high",
    cases: ["overcharged", "wrong_fee", "statement_dispute", "wrong_payout"],
    caseOnly: true,
  },
  complaint: {
    label: "شكوى على شخص",
    priority: "high",
    cases: ["complaint"],
    caseOnly: true,
  },
  danger: {
    label: "خطر على شخص",
    priority: "emergency",
    cases: ["courier_in_danger", "injury", "accident"],
    caseOnly: true,
  },
  account: {
    label: "حساب مخترق",
    priority: "emergency",
    cases: ["account_breach"],
    caseOnly: true,
  },
  app: { label: "مشكلة في التطبيق", priority: "normal", cases: ["other"] },
  other: { label: "شيء آخر", priority: "normal", cases: ["other"] },
} as const satisfies Record<string, Topic>;
export type TicketTopic = keyof typeof TICKET_TOPICS;
export const TICKET_TOPIC_CODES = Object.keys(TICKET_TOPICS) as [TicketTopic, ...TicketTopic[]];
export const topicOf = (topic: TicketTopic): Topic => TICKET_TOPICS[topic];

export const TICKET_STATUSES = {
  open: "تنتظرنا",
  waiting: "تنتظر صاحبها",
  in_case: "قضيتها مفتوحة",
  solved: "أُجيب عنها",
  closed: "مغلقة",
} as const;
export type TicketStatus = keyof typeof TICKET_STATUSES;
export const TICKET_STATUS_CODES = Object.keys(TICKET_STATUSES) as [
  TicketStatus,
  ...TicketStatus[],
];

export const TICKET_OUTCOMES = {
  confirmed: "أكد صاحبها",
  silent: "لم يرد صاحبها",
} as const;
export type TicketOutcome = keyof typeof TICKET_OUTCOMES;
export const TICKET_OUTCOME_CODES = Object.keys(TICKET_OUTCOMES) as [
  TicketOutcome,
  ...TicketOutcome[],
];

export const TICKET_RATINGS = { good: "جيد", bad: "سيئ" } as const;
export type TicketRating = keyof typeof TICKET_RATINGS;
export const TICKET_RATING_CODES = Object.keys(TICKET_RATINGS) as [TicketRating, ...TicketRating[]];

/** بلا رد من صاحبها هذه المدة تُغلق */
export const TICKET_QUIET_HOURS = 48;
export const TICKET_REOPEN_DAYS = 7;
/** السبب نفسه في فرع خلال هذه المدة يُعد تكراراً */
export const TICKET_REPEAT_DAYS = 7;

/** قبل أن تغيّرها الإدارة من شاشة الإعدادات */
export const INITIAL_URGENT_WORDS = [
  ...["تهديد", "هدد", "يهدد", "سلاح", "سكين", "مسدس", "ضرب"],
  ...["حادث", "سرقة", "حريق", "ابتزاز", "مخترق", "اختراق"],
] as const;

const plain = (text: string): string =>
  text
    .normalize("NFC")
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");

/** حروف تسبق الكلمة وليست منها: «والحادث»، «بسلاح» */
const PREFIX = "(?:[وف]?(?:ال|لل|[بكل](?:ال)?)?)";

/** الكلمة في أول الكلمة المكتوبة وليس في وسطها، فلا تكون «محادثة» حادثاً */
export function urgentWordIn(text: string, words: readonly string[]): string | null {
  const written = plain(text);
  const found = words.find((word) => {
    const root = literal(plain(word).replace(/ه$/, ""));
    return new RegExp(`(?<!\\p{L})${PREFIX}${root}`, "u").test(written);
  });
  return found ?? null;
}

/** أعلى ما يقوله الموضوع والمرسل والكلمات. لا يخفضها أحد منها */
export function ticketPriority(
  about: { topic: TicketTopic; chosen: TicketPriority | null; text: string },
  words: readonly string[],
): TicketPriority {
  const said = [
    topicOf(about.topic).priority,
    about.chosen ?? "normal",
    urgentWordIn(about.text, words) ? "emergency" : "normal",
  ] as const;
  return said.reduce((top, one) => (isAbove(one, top) ? one : top));
}
