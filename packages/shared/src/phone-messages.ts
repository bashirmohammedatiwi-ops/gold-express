/**
 * رسائل الهاتف: متى نكتب للزبون، وماذا يُكتب فيها، وكم تكلف.
 * الهاتف قد يكون بيد غيره، فلا حقل هنا لمبلغ ولا عنوان ولا اسم ولا هاتف، ولا رابط غير رابط متابعته.
 */
import type { Direction, Status } from "./shipment.ts";
import { DELIVERED_STATUSES } from "./shipment.ts";

interface Moment {
  /** كما يراه الموظف في الإعداد والسجل */
  label: string;
  initial: string;
  /** يعمل وحده يوم تشغيل القسم. والباقي بقرار */
  startsOn?: true;
}
/** نص لكل حال. حال جديدة سطر هنا، وشرطها في momentOf */
export const MOMENTS = {
  new: {
    label: "سجّلها المتجر",
    initial: "سجّل {المتجر} طلبك عندنا للتوصيل. تابعه من هنا: {رابط المتابعة}",
  },
  picked_up: {
    label: "استلمناها من المتجر",
    initial: "استلمنا طلبك من {المتجر}. تابعه من هنا: {رابط المتابعة}",
  },
  in_transit: {
    label: "في الطريق إلى مدينته",
    initial: "طلبك من {المتجر} في الطريق إلى مدينتك. تابعه من هنا: {رابط المتابعة}",
  },
  arrived: {
    label: "وصلت مدينته",
    initial: "وصل طلبك من {المتجر} إلى مدينتك ونوصله إليك قريباً. تابعه من هنا: {رابط المتابعة}",
  },
  out: {
    label: "خرج بها المندوب إليه",
    initial: "خرج المندوب بطلبك من {المتجر}. تابعه من هنا: {رابط المتابعة}",
    startsOn: true,
  },
  postponed: {
    label: "تغيّر موعدها",
    initial: "موعد طلبك من {المتجر}: {الموعد}. لتغييره: {رابط المتابعة}",
  },
  failed: {
    label: "لم يستلمها",
    initial: "لم نستطع تسليمك طلبك من {المتجر}. أخبرنا بما يناسبك: {رابط المتابعة}",
    startsOn: true,
  },
  delivered: {
    label: "سُلّمت",
    initial: "سُلّم طلبك من {المتجر}. إذا لم يصلك أو فيه مشكلة أخبرنا: {رابط المتابعة}",
  },
  returned: {
    label: "تأكد راجعها",
    initial: "طلبك من {المتجر} راجع إليه. إذا ما زلت تريده تواصل مع المتجر",
  },
  lost: {
    label: "ضاعت",
    initial: "نأسف، لم نستطع إيصال طلبك من {المتجر}. المتجر يرتب معك البديل",
  },
  cancelled: {
    label: "أُلغيت",
    initial: "أُلغي طلبك من {المتجر}. اسأل المتجر إذا لم تطلب إلغاءه",
  },
} as const satisfies Record<string, Moment>;
export type MessageMoment = keyof typeof MOMENTS;
export const MESSAGE_MOMENTS = Object.keys(MOMENTS) as [MessageMoment, ...MessageMoment[]];
export const momentStartsOn = (moment: MessageMoment): boolean =>
  (MOMENTS[moment] as Moment).startsOn === true;

/** ما يُسأل عنه من الشحنة قبل العملية وبعدها */
export interface MomentFacts {
  status: Status;
  direction: Direction;
  returnDecidedAt: Date | null;
  attemptFailedAt: Date | null;
  postponedTo: string | null;
  currentBranchId: number;
  destinationBranchId: number | null;
  /** قطعة رجعت من شحنة سُلّم قسم منها. لا ينتظرها زبون */
  splitFromId: number | null;
}
const COMING: readonly Status[] = ["new", "picked_up", "in_transit"];
const isDone = (status: Status) => DELIVERED_STATUSES.some((delivered) => delivered === status);

/** ما صار يعني الزبون الآن. null لكل عملية بيننا لا تعنيه */
export function momentOf(before: MomentFacts | null, after: MomentFacts): MessageMoment | null {
  if (after.splitFromId !== null) return null;
  const { status } = after;
  const isNew = before?.status !== status;
  if (isDone(status)) return before && isDone(before.status) ? null : "delivered";
  if (status === "lost" || status === "cancelled") return isNew ? status : null;
  if (after.returnDecidedAt !== null || after.direction === "return") {
    return after.returnDecidedAt !== null && !before?.returnDecidedAt ? "returned" : null;
  }
  if (after.postponedTo !== null && after.postponedTo !== before?.postponedTo) return "postponed";
  if (after.attemptFailedAt !== null && !before?.attemptFailedAt) return "failed";
  if (status === "at_warehouse") {
    const isHere = after.currentBranchId === after.destinationBranchId;
    return isNew && isHere && before && COMING.includes(before.status) ? "arrived" : null;
  }
  if (!isNew) return null;
  if (status === "out_for_delivery") return before && isDone(before.status) ? null : "out";
  return status === "new" || status === "picked_up" || status === "in_transit" ? status : null;
}

/** ما يصح أن يُكتب فيها. لا حقل خارج هذه القائمة */
export const MESSAGE_FIELDS = {
  "رقم الطلب": "26000123",
  المتجر: "متجر الياسمين",
  "رابط المتابعة": "https://example.iq/t/a1B2c3D4e5F6g7H8",
  الموعد: "السبت 3 كانون الثاني",
} as const;
export type MessageField = keyof typeof MESSAGE_FIELDS;
export const MESSAGE_FIELD_NAMES = Object.keys(MESSAGE_FIELDS) as MessageField[];
/** الموعد معروف عند التأجيل وحده */
export const fieldsFor = (moment: MessageMoment): MessageField[] =>
  MESSAGE_FIELD_NAMES.filter((field) => field !== "الموعد" || moment === "postponed");

const FIELD = /\{([^{}]*)\}/g;
/** null إذا كان النص سليماً */
export function textProblem(moment: MessageMoment, text: string): string | null {
  const known: readonly string[] = fieldsFor(moment);
  for (const [whole, name = ""] of text.matchAll(FIELD)) {
    if (!known.includes(name)) return `لا نعرف الحقل ${whole}. اخترها من القائمة`;
  }
  if (/[{}]/.test(text.replace(FIELD, ""))) return "قوس بلا حقل. اختر الحقول من القائمة";
  if (hasLink(text)) return "لا يُكتب رابط بيدك. اختر حقل «رابط المتابعة»";
  return null;
}
/** رابط في رسالة باسمنا لا يراجعه أحد هو أول ما يستعمله المحتال */
export const hasLink = (text: string): boolean => /https?:|www\.|[a-z0-9-]+\.[a-z]{2,}/i.test(text);

export const fillText = (text: string, values: Record<MessageField, string>): string =>
  text.replace(FIELD, (_, name: MessageField) => values[name]);

const SHOP_LETTERS = 30;
/** اسم يكتبه غيرنا يدخل رسالة باسمنا: كلمات وحدها، فلا رابط فيه ولا سطر جديد */
export const shopInText = (name: string): string =>
  name
    .replace(/[^\p{L}\p{M}\p{N} ]/gu, " ")
    .replace(/ +/g, " ")
    .trim()
    .slice(0, SHOP_LETTERS)
    .trim() || "المتجر";

/** حرف عربي واحد يجعل الجزء 70 حرفاً بدل 160. والطويلة تُقسم، ويُحسب كل جزء رسالة */
export function smsParts(text: string): number {
  const [one, each] = /^[\n\r -~]*$/.test(text) ? [160, 153] : [70, 67];
  return text.length <= one ? 1 : Math.ceil(text.length / each);
}

/** الساعة التي يصح أن يرن فيها هاتف، بتوقيت بغداد. الآن إذا كانت كذلك */
export function nextAllowed(now: Date, { from, until }: { from: number; until: number }): Date {
  const baghdad = new Date(now.getTime() + 3 * 3_600_000);
  const hour = baghdad.getUTCHours();
  if (hour >= from && hour < until) return now;
  baghdad.setUTCHours(from + (hour < from ? 0 : 24), 0, 0, 0);
  return new Date(baghdad.getTime() - 3 * 3_600_000);
}

export const MESSAGE_STATUSES = {
  waiting: "تنتظر",
  sending: "تُرسل الآن",
  sent: "أُرسلت",
  failed: "لم تُرسل",
  skipped: "تركناها",
} as const;
export type MessageStatus = keyof typeof MESSAGE_STATUSES;
export const MESSAGE_STATUS_CODES = Object.keys(MESSAGE_STATUSES) as [
  MessageStatus,
  ...MessageStatus[],
];

/** لماذا لم تصل، أو لماذا لم نرسلها */
export const MESSAGE_REASONS = {
  number: "الرقم لا يستقبل رسائل",
  provider: "لم تقبلها شركة الرسائل",
  unsure: "انقطع الاتصال، وقد تكون وصلت",
  stopped: "صاحب الرقم أوقف رسائلنا",
  passed: "تغيّرت حال الشحنة قبل إرسالها",
  off: "أُطفئت قبل إرسالها",
  late: "تأخرت يوماً، ففات نفعها",
} as const;
export type MessageReason = keyof typeof MESSAGE_REASONS;
export const MESSAGE_REASON_CODES = Object.keys(MESSAGE_REASONS) as [
  MessageReason,
  ...MessageReason[],
];

/** بعدها لا تُرسل ولا تُعاد: خبر الأمس يضلل من يقرؤه اليوم */
export const MESSAGE_HOURS = 24;
/** ما رفضته شركة الرسائل يُعاد وحده بعد هذه الدقائق. وما قد يكون وصل لا يُعاد إلا بيد موظف */
export const MESSAGE_RETRY_MINUTES = [5, 30, 120] as const;
/** تبقى الرسالة في السجل، ثم يبقى عددها وحده */
export const MESSAGE_DAYS = 30;

/** من أوقف الرسائل إلى الرقم */
export const STOPPERS = { customer: "الزبون", staff: "موظف", merchant: "التاجر" } as const;
export type Stopper = keyof typeof STOPPERS;
export const STOPPER_CODES = Object.keys(STOPPERS) as [Stopper, ...Stopper[]];

/** إعلان الإدارة للتجار: لمن */
export const AUDIENCES = {
  all: "كلهم",
  busy: "من أرسل طلبات في 30 يوماً",
  quiet: "من لم يرسل منذ 30 يوماً",
} as const;
export type Audience = keyof typeof AUDIENCES;
export const AUDIENCE_CODES = Object.keys(AUDIENCES) as [Audience, ...Audience[]];

export const ANNOUNCEMENT_STATUSES = {
  waiting: "ينتظر الموافقة",
  approved: "أُرسل",
  refused: "لم يُرسل",
} as const;
export type AnnouncementStatus = keyof typeof ANNOUNCEMENT_STATUSES;
export const ANNOUNCEMENT_STATUS_CODES = Object.keys(ANNOUNCEMENT_STATUSES) as [
  AnnouncementStatus,
  ...AnnouncementStatus[],
];
