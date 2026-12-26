/** الصور: ما نقبله منها، وكم تبقى عندنا. أرقام أولية من عندنا */
import type { FailureReason } from "./shipment.ts";

export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const PHOTO_LIMITS = {
  /** بعد أن يصغّرها الهاتف */
  bytes: 5 * 1024 * 1024,
  /** صورة ورقة من جهاز المكتب، ولا يصغّرها أحد قبلنا */
  paperBytes: 15 * 1024 * 1024,
  perMessage: 8,
  /** لكل موظف خلال 24 ساعة */
  perDay: 60,
  /** ما يصوّره التاجر من طرد واحد قبل تسليمه، ومن طروده كلها خلال 24 ساعة */
  perParcel: 3,
  perParcelDay: 300,
  /** ما يصوّره المندوب عند زبون واحد */
  perVisit: 4,
  /** لكل مندوب خلال 24 ساعة */
  perCourierDay: 300,
  longestSide: 1600,
  smallSide: 320,
  /** صورة رُفعت ولم يُرسل ما صُورت له */
  unusedDays: 2,
  /** بعد إغلاق التذكرة، ثم بعد إغلاق القضية */
  ticketDays: 180,
  caseDays: 730,
  /** صورة المندوب أو صورة الطرد قبل تسليمه، بعد انتهاء شحنتها */
  shipmentDays: 180,
} as const;

/** ما يصوّره المندوب عند الباب من شحنة فيها عيب */
export const FLAW_SHOTS = { box: "العلبة", content: "المحتوى", sticker: "الملصق" } as const;
export type FlawShot = keyof typeof FLAW_SHOTS;
export const FLAW_SHOT_CODES = Object.keys(FLAW_SHOTS) as [FlawShot, ...FlawShot[]];

const SHOTS_OF: Partial<Record<FailureReason, readonly FlawShot[]>> = {
  damaged_or_missing: ["box", "content", "sticker"],
  wrong_content: ["content", "sticker"],
};
/** بلا هذه الصور لا تُقبل النتيجة من هاتفه، لأن قضيتها تُفتح عليها */
export const shotsFor = (reason: FailureReason | undefined): readonly FlawShot[] =>
  (reason && SHOTS_OF[reason]) ?? [];
