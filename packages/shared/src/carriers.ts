/**
 * شركات التوصيل الشريكة: نسلّمها شحنات ونستلم منها. كلمة carrier في الكود تعني الشركة هنا،
 * وفي payouts من يحمل مال التاجر.
 */
import type { FailureReason } from "./shipment.ts";

/** كيف تصلنا أخبار ما عندها */
export const CARRIER_LINKS = {
  api: { label: "لها نظام نتصل به", about: "نرسل إليها الشحنة ونأخذ حالاتها وحدنا" },
  theirs: { label: "نظامها يتصل بنا", about: "نعطيها مفتاحاً ودليلاً، وترسل حالاتها" },
  portal: { label: "تعمل من بوابتها", about: "بلا نظام. تستلم وتسجل ما يحدث من بوابتها عندنا" },
  manual: { label: "بلا نظام", about: "نؤكد معها العدد بالورق، ونسجل ما تخبرنا به" },
} as const;
export type CarrierLink = keyof typeof CARRIER_LINKS;
/** أخبارها بكلماتنا كما هي، فلا يحدد أحد معاني حالاتها */
export const speaksOurWords = (link: CarrierLink): boolean =>
  link === "theirs" || link === "portal";
export const CARRIER_LINK_CODES = Object.keys(CARRIER_LINKS) as [CarrierLink, ...CarrierLink[]];

/** شكل نظام الشركة. كل شركة بنظام مختلف سطر هنا وموصّل في السيرفر */
export const CARRIER_SYSTEMS = { dahab: "نظام بشكل واجهتنا" } as const;
export type CarrierSystem = keyof typeof CARRIER_SYSTEMS;
export const CARRIER_SYSTEM_CODES = Object.keys(CARRIER_SYSTEMS) as [
  CarrierSystem,
  ...CarrierSystem[],
];

/** ماذا تعني حالتها عندنا. حالاتنا العشر تبقى كما هي، ويرى التاجر مساراً واحداً */
export const CARRIER_MEANINGS = {
  received: "وصلت مخزنها",
  moving: "تنقلها بين فروعها",
  out: "خرجت للتوصيل",
  delivered: "سُلّمت",
  partial: "سُلّم قسم منها",
  failed: "تعذر التسليم",
  postponed: "تأجلت",
  returning: "راجعة إلينا",
  returned: "أعادتها إلينا",
  lost: "ضاعت أو تلفت",
  ignored: "لا تعني لنا شيئاً",
} as const;
export type CarrierMeaning = keyof typeof CARRIER_MEANINGS;
export const CARRIER_MEANING_CODES = Object.keys(CARRIER_MEANINGS) as [
  CarrierMeaning,
  ...CarrierMeaning[],
];

/** من القائمة إلى النهاية. listed وgiven ما زالت بعهدتنا */
export const CARRIER_PARCEL_STATUSES = {
  listed: "في القائمة",
  given: "ننتظر أن تؤكدها",
  held: "بعهدتها",
  ended: "انتهت",
  removed: "أُخرجت من القائمة",
} as const;
export type CarrierParcelStatus = keyof typeof CARRIER_PARCEL_STATUSES;
export const CARRIER_PARCEL_STATUS_CODES = Object.keys(CARRIER_PARCEL_STATUSES) as [
  CarrierParcelStatus,
  ...CarrierParcelStatus[],
];

export const CARRIER_BATCH_STATUSES = ["open", "given", "done", "cancelled"] as const;
export const CARRIER_BATCH_STATUSES_TEXT: Record<(typeof CARRIER_BATCH_STATUSES)[number], string> =
  {
    open: "تُمسح الآن",
    given: "ننتظر أن تؤكد الشركة العدد",
    done: "صارت بعهدتها",
    cancelled: "أُلغيت",
  };

/** طُبّق، أو لا نعرف معناه، أو لا يُطبق ويراه من يتابع، أو لا يعني شيئاً، أو سبق تسليمنا إياها */
export const CARRIER_UPDATE_STATUSES = [
  "applied",
  "unknown",
  "refused",
  "ignored",
  "early",
] as const;
export type CarrierUpdateStatus = (typeof CARRIER_UPDATE_STATUSES)[number];

/** أبعد يوم تؤجل إليه شركة، من يوم قالته */
export const CARRIER_POSTPONE_DAYS = 30;

/** سطر في حساب الشركة. موجبه عليها */
export const CARRIER_LINE_KINDS = {
  delivery: "تسليم",
  delivery_undone: "صُحّح تسليم سُوّي",
  return_fee: "أجرة راجع",
  lost: "ضاعت عندها",
  lost_relieved: "وُجدت بعد أن حُسبت عليها",
  goods_lost: "قطع باقية لم ترجعها",
  goods_sold: "نصيبها من ثمن بضاعة بيعت",
} as const;
export type CarrierLineKind = keyof typeof CARRIER_LINE_KINDS;
export const CARRIER_LINE_KIND_CODES = Object.keys(CARRIER_LINE_KINDS) as [
  CarrierLineKind,
  ...CarrierLineKind[],
];

/** تقول مبلغاً غير مبلغنا: نأخذ برقمنا، أو برقمها */
export const CARRIER_VERDICTS = ["ours", "theirs"] as const;
export type CarrierVerdict = (typeof CARRIER_VERDICTS)[number];

/** بلا خبر منها هذه المدة: نسأل نظامها، ثم تظهر لمن يتابع */
export const CARRIER_SILENT_HOURS = 24;

export const CARRIER_PAY_WAYS = { cash: "نقداً إلى الصندوق", transfer: "حوالة" } as const;
export type CarrierPayWay = keyof typeof CARRIER_PAY_WAYS;
export const CARRIER_PAY_WAY_CODES = Object.keys(CARRIER_PAY_WAYS) as [
  CarrierPayWay,
  ...CarrierPayWay[],
];

/** ما بيننا وبينها الآن. المختلف عليه خارج الاثنين */
export interface CarrierAccount {
  /** ما قبضته لنا بعد أجرتها، وما ضاع عندها */
  theyOwe: number;
  /** ما قبضناه لها بعد أجرتنا، ووصل نقده */
  weOwe: number;
}
/** موجبه تدفعه لنا، وسالبه ندفعه لها */
export const carrierNet = ({ theyOwe, weOwe }: CarrierAccount): number => theyOwe - weOwe;

/** من حد دينها: ما عليها الآن، ومبالغ ما بعهدتها أو في طريقه إليها. ما لنا عليها لا ينقصه ما علينا */
export const carrierExposure = (theyOwe: number, onTheWay: number): number =>
  Math.max(0, theyOwe) + onTheWay;

/** من محافظة واحدة: سعر كل شركة، وما أنجزته فيها */
export interface CarrierOffer {
  carrierId: number;
  fee: number;
  delivered: number;
  finished: number;
}
/** أقل من هذا لا يكفي للحكم على نجاحها */
const ENOUGH_FINISHED = 50;
/** فرق أصغر من هذا صدفة، فيغلب السعر */
const CLEAR_GAP = 5;
const successOf = ({ delivered, finished }: CarrierOffer): number | null =>
  finished < ENOUGH_FINISHED ? null : (delivered * 100) / finished;

/** الأنجح إذا بان الفرق، وإلا فالأرخص، وإلا فالأقدم */
export function bestCarrier(offers: readonly CarrierOffer[]): number | null {
  const ranked = offers.toSorted((a, b) => a.fee - b.fee || a.carrierId - b.carrierId);
  const [cheapest] = ranked;
  if (!cheapest) return null;
  const base = successOf(cheapest);
  if (base === null) return cheapest.carrierId;
  const better = ranked
    .map((offer) => ({ ...offer, success: successOf(offer) ?? 0 }))
    .filter(({ success }) => success - base >= CLEAR_GAP)
    .toSorted((a, b) => b.success - a.success);
  return (better[0] ?? cheapest).carrierId;
}

/** ما بقي حتى تعمل. فارغة إذا اكتملت */
export type CarrierNeed = "prices" | "ceiling" | "link" | "statuses";
export const CARRIER_NEEDS: Record<CarrierNeed, string> = {
  prices: "أسعارها في المحافظات",
  ceiling: "حد دينها",
  link: "عنوان نظامها ومفتاحه",
  statuses: "معاني حالاتها",
};

/** حالة من نظامها ومعناها. السبب لما تعذر وحده */
export interface CarrierStatusMeaning {
  meaning: CarrierMeaning;
  reason: FailureReason | null;
}
