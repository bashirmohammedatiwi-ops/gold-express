/** أعمدة قائمة الشحنات. اسم العمود واحد في الشاشة وفي الملف المنزّل */
export const SHIPMENT_COLUMNS = {
  merchant: "التاجر",
  store: "المتجر",
  phone: "هاتف الزبون",
  governorate: "المحافظة",
  area: "المنطقة",
  origin: "من فرع",
  destination: "إلى فرع",
  place: "موجودة في",
  status: "الحالة",
  direction: "الاتجاه",
  holder: "بعهدة",
  turn: "الدور على",
  courier: "آخر مندوب",
  attempts: "المحاولات",
  reason: "سبب التعثر",
  postponed: "مؤجلة إلى",
  idle: "أيام بلا حركة",
  moved: "آخر حركة",
  created: "أُضيفت",
  stored: "دخلت المخزن",
  amount: "المبلغ (د.ع)",
  fee: "الأجرة (د.ع)",
  net: "للتاجر (د.ع)",
  money: "أين مالها",
  closing: "استلام نقد المندوب",
  payout: "دفعة التاجر",
  trip: "آخر رحلة",
  pieces: "القطع",
  reference: "وصل التاجر",
  oldNumber: "رقمها القديم",
} as const;
export type ShipmentColumn = keyof typeof SHIPMENT_COLUMNS;
export const SHIPMENT_COLUMN_CODES = Object.keys(SHIPMENT_COLUMNS) as [
  ShipmentColumn,
  ...ShipmentColumn[],
];

/** أعمدة جاهزة لكل عمل. رقم الشحنة واسم الزبون معها دائماً */
export const COLUMN_SETS = {
  للمتابعة: ["status", "turn", "idle", "attempts", "reason", "postponed", "courier"],
  للمال: ["merchant", "status", "amount", "fee", "net", "money", "closing", "payout"],
  للمخزن: ["governorate", "area", "place", "destination", "status", "idle", "pieces"],
} as const satisfies Record<string, readonly ShipmentColumn[]>;
