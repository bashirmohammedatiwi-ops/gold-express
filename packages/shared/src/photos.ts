/** الصور: ما نقبله منها، وكم تبقى عندنا. أرقام أولية من عندنا */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const PHOTO_LIMITS = {
  /** بعد أن يصغّرها الهاتف */
  bytes: 5 * 1024 * 1024,
  perMessage: 8,
  /** لكل موظف خلال 24 ساعة */
  perDay: 60,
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
  /** صورة المندوب، بعد انتهاء شحنتها */
  shipmentDays: 180,
} as const;
