/** حالات الشحنة العشر، واتجاهها، ومن هي بذمته، وأسباب عدم التسليم */
export const STATUSES = [
  "new",
  "picked_up",
  "at_warehouse",
  "in_transit",
  "out_for_delivery",
  "delivered",
  "partially_delivered",
  "returned",
  "lost",
  "cancelled",
] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABELS: Record<Status, string> = {
  new: "جديدة",
  picked_up: "مستلمة من التاجر",
  at_warehouse: "في المخزن",
  in_transit: "بين الفروع",
  out_for_delivery: "خرجت للتوصيل",
  delivered: "مسلّمة",
  partially_delivered: "مسلّمة جزئياً",
  returned: "أُعيدت للتاجر",
  lost: "مفقودة أو تالفة",
  cancelled: "ملغاة",
};

export const FINAL_STATUSES: readonly Status[] = [
  "delivered",
  "partially_delivered",
  "returned",
  "lost",
  "cancelled",
];
/** أخذها الزبون كلها أو قسماً منها، وقُبض مبلغها */
export const DELIVERED_STATUSES = ["delivered", "partially_delivered"] as const satisfies Status[];
export const OPEN_STATUSES = STATUSES.filter((s) => !FINAL_STATUSES.includes(s));

/** من أين دخلت الشحنة نظامنا */
export const ENTRY_SOURCE_LABELS = {
  staff: "موظف عندنا",
  app: "تطبيق التاجر",
  excel: "ملف Excel",
  link: "نظام التاجر بالربط",
  moved: "منقولة من النظام القديم",
  part: "جزء رجع من شحنة",
} as const;
export type EntrySource = keyof typeof ENTRY_SOURCE_LABELS;
export const ENTRY_SOURCES = Object.keys(ENTRY_SOURCE_LABELS) as [EntrySource, ...EntrySource[]];

export const DIRECTIONS = ["forward", "return"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** بذمة من هي الشحنة الآن */
export const HOLDER_TYPES = [
  "merchant",
  "branch",
  "courier",
  "carrier",
  "customer",
  "none",
] as const;
export type HolderType = (typeof HOLDER_TYPES)[number];

export const FAILURE_REASONS = {
  no_answer: "لا يرد",
  phone_off: "الهاتف لا يعمل",
  wrong_number: "رقم خطأ",
  refused: "رفض الطلب",
  unsuitable_product: "المنتج غير مناسب",
  damaged_or_missing: "تالفة أو ناقصة",
  wrong_content: "المحتوى غير المطلوب",
  price_difference: "اختلاف السعر",
  address_problem: "مشكلة عنوان",
  not_available: "غير متواجد",
  courier_problem: "مشكلة مع المندوب",
  stopped_by_merchant: "أوقفها التاجر",
  /** عند الزبون، ولم يصل رمز شحنة لا تُسلَّم بلا رمز. لا تُحسب زيارة عليه */
  no_code: "لم يصل رمز التسليم",
} as const;
export type FailureReason = keyof typeof FAILURE_REASONS;
/** رآها الزبون ولم يأخذها. معها وحدها قد يدفع أجرة التوصيل، فتعود إلى تاجرها بلا أجرة عليه */
const TURNED_DOWN: readonly FailureReason[] = [
  "refused",
  "unsuitable_product",
  "wrong_content",
  "price_difference",
];
export const mayPayFee = (reason: FailureReason | null | undefined): boolean =>
  reason != null && TURNED_DOWN.includes(reason);
export const FAILURE_REASON_CODES = Object.keys(FAILURE_REASONS) as [
  FailureReason,
  ...FailureReason[],
];
