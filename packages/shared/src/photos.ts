/** الصور: ما نقبله منها، وكم تبقى عندنا. أرقام أولية من عندنا */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const PHOTO_LIMITS = {
  /** بعد أن يصغّرها الهاتف */
  bytes: 5 * 1024 * 1024,
  perMessage: 8,
  /** لكل موظف خلال 24 ساعة */
  perDay: 60,
  longestSide: 1600,
  smallSide: 320,
  /** صورة رُفعت ولم يُرسل ما صُورت له */
  unusedDays: 2,
  /** بعد إغلاق التذكرة، ثم بعد إغلاق القضية */
  ticketDays: 180,
  caseDays: 730,
} as const;
