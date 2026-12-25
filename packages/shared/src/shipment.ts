/**
 * قواعد الشحنة: عشر حالات، وكل عملية لها منفذ وشرط.
 * ما ليس في OPERATIONS لا يسمح به النظام، من أي تطبيق جاء.
 */
import type { Placement, Role } from "./access.ts";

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
export const OPEN_STATUSES = STATUSES.filter((s) => !FINAL_STATUSES.includes(s));

export const DIRECTIONS = ["forward", "return"] as const;
export type Direction = (typeof DIRECTIONS)[number];

/** بذمة من هي الشحنة الآن */
export const HOLDER_TYPES = ["merchant", "branch", "courier", "customer", "none"] as const;
export type HolderType = (typeof HOLDER_TYPES)[number];

export const FAILURE_REASONS = {
  no_answer: "لا يرد",
  phone_off: "الهاتف لا يعمل",
  wrong_number: "رقم خطأ",
  refused: "رفض الطلب",
  unsuitable_product: "المنتج غير مناسب",
  price_difference: "اختلاف السعر",
  address_problem: "مشكلة عنوان",
  not_available: "غير متواجد",
  courier_problem: "مشكلة مع المندوب",
  stopped_by_merchant: "أوقفها التاجر",
} as const;
export type FailureReason = keyof typeof FAILURE_REASONS;
export const FAILURE_REASON_CODES = Object.keys(FAILURE_REASONS) as [
  FailureReason,
  ...FailureReason[],
];

export const MAX_POSTPONE_DAYS = 3;

export const OPERATION_CODES = [
  "cancel",
  "pick_up",
  "warehouse_in",
  "load_transfer",
  "arrive",
  "go_out",
  "deliver",
  "fail_attempt",
  "postpone",
  "back_to_warehouse",
  "hand_over",
  "confirm_return",
  "resend",
  "return_to_merchant",
  "declare_lost",
  "force_deliver",
  "correct_delivery",
] as const;
export type Operation = (typeof OPERATION_CODES)[number];

/** أين يجب أن يكون المنفذ: فرع المصدر، أو الفرع الذي فيه الشحنة، أو الفرع القادمة إليه */
type Place = "origin" | "current" | "next";

export interface OperationRule {
  label: string;
  roles: readonly Role[];
  from: readonly Status[];
  direction?: Direction;
  place?: Place;
  /** ينفذها المندوب الذي بعهدته الشحنة فقط */
  holderOnly?: boolean;
  /** ما يجب أن يرسله المنفذ */
  needs?: "note" | "reason" | "date";
}

const MANAGERS: readonly Role[] = ["hq_admin", "region_manager", "branch_manager"];
const WAREHOUSE: readonly Role[] = ["operations", "branch_manager"];
const FOLLOW_UP: readonly Role[] = ["support", ...MANAGERS];

export const OPERATIONS: Record<Operation, OperationRule> = {
  cancel: {
    label: "إلغاء",
    roles: ["operations", ...FOLLOW_UP],
    from: ["new"],
    place: "origin",
    needs: "note",
  },
  pick_up: { label: "استلام من التاجر", roles: ["courier"], from: ["new"], place: "origin" },
  warehouse_in: {
    label: "إدخال المخزن",
    roles: WAREHOUSE,
    from: ["new", "picked_up"],
    place: "origin",
  },
  load_transfer: {
    label: "تحميل للنقل",
    roles: ["courier"],
    from: ["at_warehouse"],
    place: "current",
  },
  arrive: { label: "وصول الفرع", roles: WAREHOUSE, from: ["in_transit"], place: "next" },
  go_out: {
    label: "خروج للتوصيل",
    roles: ["courier"],
    from: ["at_warehouse"],
    direction: "forward",
    place: "current",
  },
  deliver: { label: "تسليم", roles: ["courier"], from: ["out_for_delivery"], holderOnly: true },
  fail_attempt: {
    label: "لم تُسلَّم",
    roles: ["courier"],
    from: ["out_for_delivery"],
    holderOnly: true,
    needs: "reason",
  },
  postpone: {
    label: "تأجيل",
    roles: ["courier"],
    from: ["out_for_delivery"],
    holderOnly: true,
    needs: "date",
  },
  back_to_warehouse: {
    label: "رجوع للمخزن",
    roles: WAREHOUSE,
    from: ["out_for_delivery"],
    place: "current",
  },
  hand_over: {
    label: "نقل لمندوب آخر",
    roles: ["courier"],
    from: ["out_for_delivery"],
    place: "current",
  },
  confirm_return: {
    label: "تأكيد الراجع",
    roles: FOLLOW_UP,
    from: ["at_warehouse"],
    direction: "forward",
    needs: "note",
  },
  resend: {
    label: "إعادة إرسال",
    roles: FOLLOW_UP,
    from: ["at_warehouse"],
    direction: "return",
    needs: "note",
  },
  return_to_merchant: {
    label: "تسليم الراجع للتاجر",
    roles: ["courier", ...WAREHOUSE],
    from: ["at_warehouse"],
    direction: "return",
    place: "origin",
  },
  declare_lost: {
    label: "إعلان فقدان أو تلف",
    roles: MANAGERS,
    from: OPEN_STATUSES,
    place: "current",
    needs: "note",
  },
  force_deliver: {
    label: "تسليم إجباري",
    roles: ["branch_manager"],
    from: ["out_for_delivery"],
    place: "current",
    needs: "note",
  },
  correct_delivery: {
    label: "تصحيح تسليم",
    roles: MANAGERS,
    from: ["delivered"],
    place: "current",
    needs: "note",
  },
};

export interface ShipmentState {
  status: Status;
  direction: Direction;
  originBranchId: number;
  destinationBranchId: number | null;
  currentBranchId: number;
  nextBranchId: number | null;
  holderType: HolderType;
  holderUserId: string | null;
}

export type Refusal =
  | "not_your_role"
  | "wrong_status"
  | "wrong_direction"
  | "other_branch"
  | "not_holder"
  | "already_holder"
  | "needs_area"
  | "already_there"
  | "not_there_yet";

/** أسباب واضحة لمن يمسح، بدل «خطأ» عام */
export const REFUSAL_LABELS: Record<Refusal, string> = {
  not_your_role: "هذه العملية ليست من صلاحية دورك",
  wrong_status: "حالة الشحنة لا تسمح بهذه العملية",
  wrong_direction: "اتجاه الشحنة لا يسمح بهذه العملية",
  other_branch: "الشحنة لفرع آخر",
  not_holder: "الشحنة ليست بعهدتك",
  already_holder: "الشحنة بعهدتك أصلاً",
  needs_area: "حدد منطقة الشحنة أولاً",
  already_there: "الشحنة في فرع وجهتها، ولا تحتاج نقلاً",
  not_there_yet: "الشحنة لم تصل فرع الوجهة بعد",
};

/** الفرع الذي يجب أن تصله الشحنة في اتجاهها الحالي */
export const targetBranch = (s: ShipmentState): number | null =>
  s.direction === "return" ? s.originBranchId : s.destinationBranchId;

/** يرجع سبب الرفض، أو null إذا كانت العملية مسموحة */
export function refusal(
  operation: Operation,
  actor: Placement & { id: string },
  s: ShipmentState,
): Refusal | null {
  const rule = OPERATIONS[operation];
  if (!rule.roles.includes(actor.role)) return "not_your_role";
  if (!rule.from.includes(s.status)) return "wrong_status";
  if (rule.direction && rule.direction !== s.direction) return "wrong_direction";
  // من نطاقه أوسع من فرع واحد لا يقف في مكان محدد، ورؤيته للشحنة تكفي
  if (rule.place && actor.branchId !== null) {
    const place = {
      origin: s.originBranchId,
      current: s.currentBranchId,
      next: s.nextBranchId,
    }[rule.place];
    if (place !== actor.branchId) return "other_branch";
  }
  if (rule.holderOnly && s.holderUserId !== actor.id) return "not_holder";

  const target = targetBranch(s);
  switch (operation) {
    case "hand_over":
      return s.holderUserId === actor.id ? "already_holder" : null;
    case "load_transfer":
      if (target === null) return "needs_area";
      return target === s.currentBranchId ? "already_there" : null;
    case "go_out":
      if (target === null) return "needs_area";
      return target === s.currentBranchId ? null : "not_there_yet";
    case "return_to_merchant":
      return s.currentBranchId === s.originBranchId ? null : "not_there_yet";
    default:
      return null;
  }
}

export const availableOperations = (
  actor: Placement & { id: string },
  s: ShipmentState,
): Operation[] => OPERATION_CODES.filter((op) => refusal(op, actor, s) === null);

// ─── رقم الشحنة ───
// خوارزمية Damm: تكشف كل خطأ في رقم واحد وكل تبديل بين رقمين متجاورين
const DAMM = [
  "0317598642",
  "7092154863",
  "4206871359",
  "1750983426",
  "6123045978",
  "3674209581",
  "5869720134",
  "8945362017",
  "9438617205",
  "2581436790",
];

function dammDigit(digits: string): string {
  let state = 0;
  for (const digit of digits) state = Number(DAMM[state]?.[Number(digit)]);
  return String(state);
}

/** تسعة أرقام متسلسلة وبعدها خانة تحقق */
export function shipmentNumber(sequence: number): string {
  const body = String(100_000_000 + sequence);
  return body + dammDigit(body);
}

export const isShipmentNumber = (text: string): boolean =>
  /^\d{10,}$/.test(text) && dammDigit(text) === "0";

/** 0770•••4567 */
export const maskPhone = (phone: string): string =>
  phone.length < 8 ? "•".repeat(phone.length) : `${phone.slice(0, 4)}•••${phone.slice(-4)}`;
