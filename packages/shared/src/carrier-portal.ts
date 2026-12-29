/**
 * بوابة شركة توصيل بلا نظام: من يدخلها، وأين شحناتها، وما يمكن أن تقوله عن كل واحدة.
 * الخادم والشاشة يسألان الدوال نفسها، فلا يظهر زر يرفضه السيرفر.
 */
import type { CarrierMeaning } from "./carriers.ts";
import { FAILURE_REASON_CODES, type FailureReason } from "./shipment.ts";

/** كلمتان تكفيان: من يعمل على الشحنات، ومن يرى معها الحساب ومن يعمل */
export const CARRIER_USER_JOBS = {
  manager: { label: "مدير", about: "الشحنات والحساب والمطابقة، ومن يدخل البوابة" },
  worker: { label: "موظف", about: "يستلم الشحنات ويسجل ما حدث لها، ولا يرى الحساب" },
} as const;
export type CarrierUserJob = keyof typeof CARRIER_USER_JOBS;
export const CARRIER_USER_JOB_CODES = Object.keys(CARRIER_USER_JOBS) as [
  CarrierUserJob,
  ...CarrierUserJob[],
];
/** أكثر من هذا يعني أن رقماً يُضاف ولا يُوقف */
export const CARRIER_USERS_MOST = 30;

export const CARRIER_USER_STATES = {
  working: "يعمل",
  invited: "لم يدخل بعد",
  expired: "انتهت دعوته",
  stopped: "متوقف",
} as const;
export type CarrierUserState = keyof typeof CARRIER_USER_STATES;
export const CARRIER_USER_STATE_CODES = Object.keys(CARRIER_USER_STATES) as [
  CarrierUserState,
  ...CarrierUserState[],
];

/** أين الشحنة كما تراها الشركة. ما في القائمة ولم يخرج إليها ليس هنا */
export const PORTAL_PLACES = {
  waiting: "بانتظار تأكيدكم",
  with_you: "عندكم",
  to_return: "ترجع إلينا",
  on_way_back: "أعدتموها",
  ended: "انتهت",
} as const;
export type PortalPlace = keyof typeof PORTAL_PLACES;
export const PORTAL_PLACE_CODES = Object.keys(PORTAL_PLACES) as [PortalPlace, ...PortalPlace[]];

export const PORTAL_LINE_FILTERS = {
  open: "لم تُسوَّ بعد",
  disputed: "مبلغها موقوف",
  settled: "دخلت تسوية",
} as const;

/** ما تقوله الشركة، بكلامها هي. المعنى نفسه الذي يرسله نظام شركة مربوطة */
export const PORTAL_SAYINGS = {
  received: "استلمتموها",
  out: "خرجت للتوصيل مرة ثانية",
  delivered: "سُلّمت للزبون",
  partial: "أخذ الزبون قسماً منها",
  failed: "تعذر التسليم",
  postponed: "تأجلت",
  returning: "لن تُسلَّم، وترجع إلينا",
  returned: "أعدتموها إلينا",
  lost: "ضاعت أو تلفت",
} as const satisfies Partial<Record<CarrierMeaning, string>>;
export type PortalSaying = keyof typeof PORTAL_SAYINGS;
export const PORTAL_SAYING_CODES = Object.keys(PORTAL_SAYINGS) as [PortalSaying, ...PortalSaying[]];

/** الرمز لشحنات مندوبينا، ولا تعرفه شركة أخرى */
export const PORTAL_REASONS = FAILURE_REASON_CODES.filter((reason) => reason !== "no_code");

/** ما يمكن أن يحدث لها الآن، والأكثر أولاً. قبل أن تؤكد استلامها لا شيء غيره */
export function sayingsAt(place: PortalPlace, { wasTried }: { wasTried: boolean }): PortalSaying[] {
  switch (place) {
    case "with_you":
      return [
        ...(["delivered", "failed", "postponed", "partial"] as const),
        ...(wasTried ? (["out"] as const) : []),
        ...(["returning", "lost"] as const),
      ];
    case "to_return":
      return ["returned", "lost"];
    default:
      return [];
  }
}

/** كلمة الشركة كما يكتبها نظام شركة مربوطة، فتمر من طريقه نفسه */
export const codeOfSaying = (saying: PortalSaying, reason: FailureReason | null): string =>
  saying === "failed" ? `failed.${reason ?? "not_available"}` : saying;

/** آخر ما قيل عنها بكلام الشركة. ما كتبه نظام آخر أو موظفنا قد لا يكون من كلماتنا */
export function wordsOfCode(code: string): { saying: PortalSaying; reason: string | null } | null {
  const [word, reason = null] = code.split(".");
  const saying = PORTAL_SAYING_CODES.find((one) => one === word);
  return saying ? { saying, reason } : null;
}
