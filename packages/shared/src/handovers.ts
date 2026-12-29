/** ما ينتقل بين التاجر وبيننا بعدٍّ واحد يؤكده الطرفان: شحناته عند الاستلام، ورواجعه عند تسليمها */
import type { Office } from "./deadlines.ts";
import { formatDate, isoDayOf } from "./format.ts";
import { addDays, isWorkDay, nextWorkDay, WEEKDAYS } from "./work-days.ts";

export const PICKUP_PARTS = { morning: "صباحاً", afternoon: "بعد الظهر" } as const;
export type PickupPart = keyof typeof PICKUP_PARTS;
export const PICKUP_PART_CODES = Object.keys(PICKUP_PARTS) as [PickupPart, ...PickupPart[]];

/** أول ساعة من «بعد الظهر» */
const NOON = 13;
/** آخر ساعة يُطلب فيها مندوب لليوم نفسه */
const SAME_DAY_UNTIL = 12;

export interface PickupTime {
  day: string;
  part: PickupPart;
}
const moment = (day: string, hour: number) =>
  new Date(Date.parse(`${day}T00:00:00+03:00`) + hour * 3_600_000);

/** المواعيد التي يختار منها التاجر الآن */
export function pickupTimes(now: Date, { calendar }: Pick<Office, "calendar">): PickupTime[] {
  const today = isoDayOf(now);
  const next = nextWorkDay(today, calendar);
  const later: PickupTime[] = [
    { day: next, part: "morning" },
    { day: next, part: "afternoon" },
  ];
  const isOpenToday = isWorkDay(today, calendar) && now < moment(today, SAME_DAY_UNTIL);
  return isOpenToday ? [{ day: today, part: "afternoon" }, ...later] : later;
}

/** متى ينتهي الموعد. بعده يصير الطلب متأخراً */
export const pickupEnds = ({ day, part }: PickupTime, { hours }: Pick<Office, "hours">): Date =>
  moment(day, part === "morning" ? NOON : hours.closesAt);

/** «غداً صباحاً» */
export function pickupTimeText({ day, part }: PickupTime, today: string): string {
  return `${dayName(day, today)} ${PICKUP_PARTS[part]}`;
}
function dayName(day: string, today: string): string {
  if (day === today) return "اليوم";
  if (day === addDays(today, 1)) return "غداً";
  if (day === addDays(today, -1)) return "أمس";
  return day < today ? formatDate(day) : (WEEKDAYS[new Date(day).getUTCDay()] ?? "");
}

export const PICKUP_STATUSES = {
  waiting: "بلا مندوب",
  assigned: "عند المندوب",
  on_way: "المندوب في الطريق",
  done: "استُلمت",
  cancelled: "أُلغي",
} as const;
export type PickupStatus = keyof typeof PICKUP_STATUSES;
export const PICKUP_STATUS_CODES = Object.keys(PICKUP_STATUSES) as [
  PickupStatus,
  ...PickupStatus[],
];

/** وصل المندوب ولم يستلم شيئاً. يعود الطلب إلى الفرع */
export const PICKUP_MISSES = {
  closed: "المكان مغلق",
  nobody: "لم يجد من يسلّمه",
  not_ready: "الشحنات غير جاهزة",
} as const;
export type PickupMiss = keyof typeof PICKUP_MISSES;
export const PICKUP_MISS_CODES = Object.keys(PICKUP_MISSES) as [PickupMiss, ...PickupMiss[]];

export const HANDOVER_KINDS = { pickup: "استلام من التاجر", return: "تسليم الراجع" } as const;
export type HandoverKind = keyof typeof HANDOVER_KINDS;
export const HANDOVER_KIND_CODES = Object.keys(HANDOVER_KINDS) as [HandoverKind, ...HandoverKind[]];

export const HANDOVER_STATUSES = {
  counting: "قيد العد",
  confirming: "ينتظر تأكيد التاجر",
  done: "مؤكد",
  cancelled: "أُلغي",
} as const;
export type HandoverStatus = keyof typeof HANDOVER_STATUSES;
export const HANDOVER_STATUS_CODES = Object.keys(HANDOVER_STATUSES) as [
  HandoverStatus,
  ...HandoverStatus[],
];

/** راجع أُكد باسم كُتب بلا تطبيق: مدة اعتراض صاحبه عليه */
export const OBJECTION_HOURS = 48;
export const objectionEnds = (confirmedAt: Date): Date =>
  new Date(confirmedAt.getTime() + OBJECTION_HOURS * 3_600_000);

/** ما وجده التاجر في راجع واحد. غير المذكورة استلمها سليمة */
export const RETURN_FLAWS = {
  not_received: "لم أستلمها",
  damaged: "تالفة",
  incomplete: "ناقصة",
  wrong: "ليست بضاعتي",
} as const;
export type ReturnFlaw = keyof typeof RETURN_FLAWS;
export const RETURN_FLAW_CODES = Object.keys(RETURN_FLAWS) as [ReturnFlaw, ...ReturnFlaw[]];
