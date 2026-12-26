/**
 * ما نخبر به نظام التاجر. الاسم ثابت بعد نشره، وحدث جديد سطر جديد هنا.
 * لا يحمل الحدث هاتف زبون ولا عنوانه: يصل إلى سيرفر لا نعرفه، ومن يحتاجهما يقرأ الشحنة بمفتاحه.
 */
import type { TestStepName } from "./api-test-life.ts";
import type { MemberPower } from "./merchant-team.ts";

interface ApiEventRule {
  ar: string;
  en: string;
  /** يصل إلى مفتاح عنده واحدة منها */
  powers: readonly MemberPower[];
}
const parcel = (ar: string, en: string) =>
  ({ ar, en, powers: ["shipments.read"] }) as const satisfies ApiEventRule;

export const API_EVENTS = {
  "shipment.picked_up": parcel("استلمناها من التاجر", "We collected it from you"),
  "shipment.arrived": parcel("وصلت الفرع الذي يوصلها", "It reached the delivering branch"),
  "shipment.out_for_delivery": parcel("خرجت للتوصيل", "It is out for delivery"),
  "shipment.delivered": parcel("سُلّمت", "It was delivered"),
  "shipment.partially_delivered": parcel("أخذ الزبون قسماً منها", "The customer kept a part of it"),
  "shipment.failed": parcel("لم تُسلَّم، ومعها السبب", "A delivery attempt failed, with the reason"),
  "shipment.postponed": parcel("تأجلت إلى يوم آخر", "It was moved to another day"),
  "shipment.delivery_cancelled": parcel(
    "أُلغي تسجيل تسليمها، وعادت مفتوحة",
    "Its delivery was recorded by mistake and is undone",
  ),
  "shipment.returning": parcel("راجعة إلى التاجر", "It is on its way back to you"),
  "shipment.returned": parcel("رجعت إلى التاجر", "It is back with you"),
  "shipment.lost": parcel("مفقودة أو تالفة", "It is lost or damaged"),
  "shipment.found": parcel("وُجدت بعد ضياعها", "It was found again"),
  "shipment.cancelled": parcel("أُلغيت", "It was cancelled"),
  "shipment.updated": parcel(
    "تغيّر مبلغها أو هاتفها أو عنوانها",
    "Its amount, phone or address changed",
  ),
  "shipment.approved": parcel("وافق المدير على قيمتها العالية", "Its high value was approved"),
  "shipment.rejected": parcel("لم يوافق المدير على قيمتها", "Its high value was refused"),
  "approval.requested": parcel(
    "يطلب الزبون مبلغاً آخر، وننتظر جوابك",
    "The customer wants another amount and we wait for your answer",
  ),
  "approval.ended": parcel("انتهى طلب المبلغ، ومعه نتيجته", "The amount request ended"),
  "case.updated": parcel(
    "رد جديد على مشكلة في شحنة، أو تغيّر حالها",
    "A case about a shipment has a new reply or a new status",
  ),
  "compensation.decided": {
    ar: "قرار التعويض ومبلغه",
    en: "The decision on a compensation, with its amount",
    powers: ["claims.open", "money.use"],
  },
  "statement.ready": {
    ar: "كشف جاهز للدفع",
    en: "A statement is ready to be paid",
    powers: ["money.use"],
  },
  "statement.changed": {
    ar: "نقص مبلغ الكشف قبل دفعه",
    en: "The amount of a statement went down before it was paid",
    powers: ["money.use"],
  },
  "statement.cancelled": {
    ar: "أُلغي كشف كان جاهزاً، وقد يأتي بعده بديله",
    en: "A ready statement was cancelled. Another may replace it",
    powers: ["money.use"],
  },
  "statement.paid": { ar: "دُفع الكشف", en: "A statement was paid", powers: ["money.use"] },
  "merchant.updated": {
    ar: "وافق تاجر على الانضمام إليك أو رفض أو خرج. للشركاء",
    en: "A merchant agreed to join you, refused or left. For partners",
    powers: ["shipments.create"],
  },
  /** لا يحدث وحده: يرسله صاحب الحساب إلى عنوان واحد ليجرب الوصول */
  ping: { ar: "تجربة الوصول", en: "A test of the link", powers: [] },
} as const satisfies Record<string, ApiEventRule>;
export type ApiEventType = keyof typeof API_EVENTS;
export const API_EVENT_TYPES = Object.keys(API_EVENTS) as [ApiEventType, ...ApiEventType[]];
export type ShipmentEventType = Extract<ApiEventType, `shipment.${string}`>;

export const TEST_STEP_EVENTS: Record<TestStepName, ShipmentEventType> = {
  picked_up: "shipment.picked_up",
  arrived: "shipment.arrived",
  out_for_delivery: "shipment.out_for_delivery",
  delivered: "shipment.delivered",
  failed: "shipment.failed",
  returning: "shipment.returning",
  returned: "shipment.returned",
};

export const EVENT_DAYS = 30;

/** بعد كل محاولة فاشلة ننتظر أطول. عشر محاولات في ثلاثة أيام، ثم يبقى في السجل ليُعاد باليد */
const MINUTES = [1, 5, 30, 120, 300, 600, 840, 1200, 1440];
/** null إذا انتهت المحاولات */
export const retryAfterMinutes = (attempts: number): number | null => MINUTES[attempts - 1] ?? null;

/** فشل متتابع بهذا العدد يعني أن السيرفر كله لا يستقبل، لا إشعاراً واحداً فيه خطأ */
export const OUTAGE_FAILURES = 5;
const OUTAGE_MINUTES = [1, 2, 5, 15, 30];
const LONGEST_WAIT = 60;
/** أثناء العطل نسأل السيرفر بإشعار واحد كل مدة، وما بقي ينتظر بدوره ولا تنقص محاولاته */
export function outageWaitMinutes(failures: number): number | null {
  if (failures < OUTAGE_FAILURES) return null;
  return OUTAGE_MINUTES[failures - OUTAGE_FAILURES] ?? LONGEST_WAIT;
}
/** بعدها يتوقف الإرسال حتى يعيده صاحب الحساب */
export const OUTAGE_DAYS = 3;
/** بعد تبديل السر نوقع بالقديم والجديد معاً */
export const OLD_SIGNING_HOURS = 24;
