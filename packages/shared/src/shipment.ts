/**
 * قواعد الشحنة: عشر حالات، وكل عملية لها صلاحية وشرط.
 * ما ليس في OPERATIONS لا يسمح به النظام، من أي تطبيق جاء.
 */
import { can, type Permission, type PermissionHolder } from "./access.ts";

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
export const FAILURE_REASON_CODES = Object.keys(FAILURE_REASONS) as [
  FailureReason,
  ...FailureReason[],
];

export const OPERATION_CODES = [
  "cancel",
  "pick_up",
  "warehouse_in",
  "load_transfer",
  "unload",
  "arrive",
  "go_out",
  "start_visit",
  "deliver",
  "fail_attempt",
  "postpone",
  "not_reached",
  "keep",
  "extend_keep",
  "report_missing",
  "back_to_warehouse",
  "hand_over",
  "confirm_return",
  "set_date",
  "resend",
  "return_to_merchant",
  "declare_lost",
  "force_deliver",
  "correct_delivery",
  "cancel_delivery",
  "explain_off_hours",
  "recover",
] as const;
export type Operation = (typeof OPERATION_CODES)[number];

/** أين يجب أن يكون المنفذ: فرع المصدر، أو الفرع الذي فيه الشحنة، أو الفرع القادمة إليه */
type Position = "origin" | "current" | "next";

export interface OperationRule {
  label: string;
  /** تكفي واحدة منها */
  permissions: readonly Permission[];
  from: readonly Status[];
  direction?: Direction;
  position?: Position;
  /** ينفذها المندوب الذي بعهدته الشحنة فقط */
  holderOnly?: boolean;
  /** يسجلها موظف الفرع أيضاً باسم مندوب واقف أمامه، بإحدى هذه الصلاحيات */
  onBehalf?: readonly Permission[];
  /** لا تُطلب وحدها على شحنة، بل ينفذها قسمها بعد فحوصه: يوم المندوب، أو الرحلة، أو العد مع التاجر، أو تعويضها */
  within?: "courier_day" | "trip" | "handover" | "compensation" | "follow_up";
  /** ما يجب أن يرسله المنفذ */
  needs?: "note" | "reason" | "date";
}

export const OPERATIONS: Record<Operation, OperationRule> = {
  cancel: {
    label: "إلغاء الشحنة",
    permissions: ["shipments.cancel"],
    from: ["new"],
    position: "origin",
    needs: "note",
  },
  pick_up: {
    label: "استلام من التاجر",
    permissions: ["shipments.carry"],
    from: ["new"],
    position: "origin",
    within: "handover",
  },
  warehouse_in: {
    label: "إدخال المخزن",
    permissions: ["shipments.store"],
    from: ["new", "picked_up"],
    position: "origin",
  },
  load_transfer: {
    label: "تحميل للنقل",
    permissions: ["shipments.carry"],
    onBehalf: ["shipments.store"],
    from: ["at_warehouse"],
    position: "current",
    within: "trip",
  },
  unload: {
    label: "إنزال قبل انطلاق الرحلة",
    permissions: ["shipments.store"],
    from: ["in_transit"],
    position: "current",
  },
  arrive: {
    label: "وصول الفرع",
    permissions: ["shipments.store"],
    from: ["in_transit"],
    position: "next",
  },
  go_out: {
    label: "خروج للتوصيل",
    permissions: ["shipments.carry"],
    onBehalf: ["shipments.store"],
    from: ["at_warehouse"],
    direction: "forward",
    position: "current",
  },
  start_visit: {
    label: "دخلت قائمة المندوب",
    permissions: ["shipments.carry"],
    onBehalf: ["couriers.witness"],
    from: ["out_for_delivery"],
    holderOnly: true,
    within: "courier_day",
  },
  deliver: {
    label: "تسليم",
    permissions: ["shipments.carry"],
    from: ["out_for_delivery"],
    holderOnly: true,
  },
  fail_attempt: {
    label: "لم تُسلَّم",
    permissions: ["shipments.carry"],
    // ما أخذه من الزبون راجع إلى التاجر، ولا زيارة له
    direction: "forward",
    from: ["out_for_delivery"],
    holderOnly: true,
    onBehalf: ["couriers.witness"],
    needs: "reason",
  },
  postpone: {
    label: "تأجيل",
    permissions: ["shipments.carry"],
    direction: "forward",
    from: ["out_for_delivery"],
    holderOnly: true,
    onBehalf: ["couriers.witness"],
    needs: "date",
  },
  not_reached: {
    label: "لم يصل إليها",
    permissions: ["shipments.carry"],
    // المتابعة تسجلها عنه بعد مكالمة، إذا لم يستطع العمل بما تغير
    onBehalf: ["couriers.witness", "shipments.follow_up"],
    direction: "forward",
    from: ["out_for_delivery"],
    holderOnly: true,
  },
  keep: {
    label: "بقيت مع المندوب",
    permissions: ["couriers.witness"],
    from: ["out_for_delivery"],
    position: "current",
    within: "courier_day",
  },
  extend_keep: {
    label: "تمديد بقائها مع المندوب يوماً",
    permissions: ["couriers.supervise"],
    from: ["out_for_delivery"],
    position: "current",
    needs: "note",
  },
  report_missing: {
    label: "لم تُعثر عليها",
    permissions: ["shipments.store", "couriers.witness", "shipments.carry"],
    // قالها المندوب في مكالمة عن تغيير
    onBehalf: ["shipments.follow_up", "couriers.witness"],
    from: ["at_warehouse", "in_transit", "out_for_delivery"],
    needs: "note",
  },
  back_to_warehouse: {
    label: "رجوع للمخزن",
    permissions: ["shipments.store"],
    from: ["out_for_delivery"],
    position: "current",
  },
  hand_over: {
    label: "نقل لمندوب آخر",
    permissions: ["shipments.carry"],
    onBehalf: ["shipments.store"],
    from: ["out_for_delivery"],
    position: "current",
  },
  confirm_return: {
    label: "تأكيد الراجع",
    permissions: ["shipments.follow_up"],
    from: ["at_warehouse", "out_for_delivery"],
    direction: "forward",
    needs: "note",
  },
  set_date: {
    label: "موعد من المتابعة",
    permissions: ["shipments.follow_up"],
    from: OPEN_STATUSES,
    direction: "forward",
    within: "follow_up",
  },
  resend: {
    label: "إعادة إرسال",
    permissions: ["shipments.follow_up"],
    from: ["at_warehouse"],
    direction: "return",
    needs: "note",
  },
  return_to_merchant: {
    label: "تسليم الراجع للتاجر",
    permissions: ["shipments.carry", "shipments.store"],
    from: ["at_warehouse"],
    direction: "return",
    position: "origin",
    within: "handover",
  },
  declare_lost: {
    label: "إعلان فقدان أو تلف",
    permissions: ["shipments.resolve"],
    from: OPEN_STATUSES,
    position: "current",
    needs: "note",
  },
  force_deliver: {
    label: "تسليم إجباري",
    permissions: ["shipments.force_deliver"],
    from: ["out_for_delivery"],
    position: "current",
    needs: "note",
  },
  correct_delivery: {
    label: "تصحيح تسليم",
    permissions: ["shipments.resolve"],
    from: DELIVERED_STATUSES,
    position: "current",
    needs: "note",
  },
  cancel_delivery: {
    label: "إلغاء تسليم بعد الإقفال",
    permissions: ["shipments.resolve"],
    from: DELIVERED_STATUSES,
    position: "current",
    needs: "note",
  },
  explain_off_hours: {
    label: "توضيح تسليم خارج الدوام",
    permissions: ["couriers.supervise"],
    from: DELIVERED_STATUSES,
    position: "current",
    needs: "note",
  },
  recover: {
    label: "وُجدت بعد إعلان فقدانها",
    permissions: ["shipments.store", "compensations.approve"],
    from: ["lost"],
    position: "current",
    within: "compensation",
  },
};

/** ما يُطلب وحده على شحنة. غيرها ينفذه قسمه بعد فحوصه */
export const DIRECT_OPERATIONS = OPERATION_CODES.filter((op) => !OPERATIONS[op].within);

/** من يملك واحدة منها ينفذ عملية ما */
export const OPERATION_PERMISSIONS = [
  ...new Set(
    Object.values(OPERATIONS).flatMap(({ permissions, onBehalf = [] }: OperationRule) => [
      ...permissions,
      ...onBehalf,
    ]),
  ),
];

export interface ShipmentState {
  status: Status;
  direction: Direction;
  originBranchId: number;
  destinationBranchId: number | null;
  currentBranchId: number;
  nextBranchId: number | null;
  holderType: HolderType;
  holderUserId: string | null;
  /** تأكد راجعها وهي مع المندوب. يتغير اتجاهها عندما تدخل المخزن */
  returnDecidedAt: Date | null;
  keepExtendedAt: Date | null;
  /** سُلّمت ويوم المندوب غير مفتوح، وتنتظر توضيح المشرف */
  offHoursAt: Date | null;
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
  | "not_there_yet"
  | "already_decided"
  | "already_extended"
  | "nothing_to_explain";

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
  already_decided: "راجعها مؤكد، وينتظر دخولها المخزن",
  already_extended: "مُددت مرة في هذا الخروج، ولا تُمدد مرتين",
  nothing_to_explain: "لا تنتظر توضيحاً",
};

/** الفرع الذي يجب أن تصله الشحنة في اتجاهها الحالي */
export const targetBranch = (s: ShipmentState): number | null =>
  s.direction === "return" ? s.originBranchId : s.destinationBranchId;

/** من يريد تنفيذ العملية */
export interface Operator extends PermissionHolder {
  id: string;
  /** الفروع التي يعمل فيها: فرعه، أو فروع إقليمه. null لمن نطاقه الشركة كلها */
  branchIds: readonly number[] | null;
}

export const worksIn = ({ branchIds }: Operator, branchId: number | null): boolean =>
  branchIds === null || (branchId !== null && branchIds.includes(branchId));

/**
 * يرجع سبب الرفض، أو null إذا كانت العملية مسموحة.
 * courierId المندوب الذي تُسجل العملية باسمه، إذا نفذها موظف الفرع عنه.
 */
export function refusal(
  operation: Operation,
  actor: Operator,
  s: ShipmentState,
  courierId = actor.id,
): Refusal | null {
  const rule = OPERATIONS[operation];
  const forAnother = courierId !== actor.id;
  const permissions = forAnother ? (rule.onBehalf ?? []) : rule.permissions;
  if (!permissions.some((permission) => can(actor, permission))) return "not_your_role";
  if (!rule.from.includes(s.status)) return "wrong_status";
  if (rule.direction && rule.direction !== s.direction) return "wrong_direction";
  // رؤية الشحنة لا تكفي: فرع المصدر يراها وهي في فرع آخر
  if (rule.position) {
    const branchId = {
      origin: s.originBranchId,
      current: s.currentBranchId,
      next: s.nextBranchId,
    }[rule.position];
    if (!worksIn(actor, branchId)) return "other_branch";
  }
  if (forAnother && !worksIn(actor, s.currentBranchId)) return "other_branch";
  if (rule.holderOnly && s.holderUserId !== courierId) return "not_holder";

  const target = targetBranch(s);
  switch (operation) {
    case "hand_over":
      return s.holderUserId === courierId ? "already_holder" : null;
    case "report_missing":
      // المندوب يبلّغ عما معه، والشاهد عما مع المندوب أمامه، وموظف المخزن عن كل شيء
      if (!can(actor, "shipments.store")) {
        if (s.status !== "out_for_delivery") return "not_your_role";
        if (!can(actor, "couriers.witness") && s.holderUserId !== courierId) return "not_holder";
      }
      // الناقص من رحلة يبلّغ عنه فرع الوصول، وهي ما زالت على ذمة الطريق
      return worksIn(actor, s.currentBranchId) || worksIn(actor, s.nextBranchId)
        ? null
        : "other_branch";
    case "confirm_return":
    case "set_date":
      return s.returnDecidedAt ? "already_decided" : null;
    case "extend_keep":
      return s.keepExtendedAt ? "already_extended" : null;
    case "explain_off_hours":
      return s.offHoursAt ? null : "nothing_to_explain";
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

/** ما ينفذه المستخدم بنفسه من صفحة الشحنة الآن */
export const availableOperations = (actor: Operator, s: ShipmentState): Operation[] =>
  DIRECT_OPERATIONS.filter((op) => refusal(op, actor, s) === null);
