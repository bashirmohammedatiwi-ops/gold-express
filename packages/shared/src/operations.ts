/**
 * كل عملية لها صلاحية وشرط. ما ليس في OPERATIONS لا يسمح به النظام، من أي تطبيق جاء.
 * جدول يُقرأ سطراً سطراً، فيبقى في ملف واحد مهما طال
 */
import type { Permission } from "./access.ts";
import { DELIVERED_STATUSES, type Direction, OPEN_STATUSES, type Status } from "./shipment.ts";

export const OPERATION_CODES = [
  "cancel",
  "pick_up",
  "warehouse_in",
  "load_transfer",
  "unload",
  "arrive",
  "go_out",
  "give_to_carrier",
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
  "take_back",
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
  /** لا تُطلب وحدها على شحنة، بل ينفذها قسمها بعد فحوصه: يوم المندوب، أو الرحلة، أو العد مع التاجر، أو تعويضها، أو شركة التوصيل، أو مبلغها */
  within?:
    | "courier_day"
    | "trip"
    | "handover"
    | "compensation"
    | "follow_up"
    | "carrier"
    | "amounts";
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
  /** شركة توصيل أكدت أنها استلمتها، فتصير بعهدتها */
  give_to_carrier: {
    label: "استلمتها شركة توصيل",
    permissions: ["shipments.store"],
    from: ["at_warehouse"],
    direction: "forward",
    position: "current",
    within: "carrier",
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
    label: "إلغاء تسليم بعد انتهاء اليوم",
    permissions: ["shipments.resolve"],
    from: DELIVERED_STATUSES,
    position: "current",
    needs: "note",
  },
  /** ندم الزبون على قطعة بعد يوم. البقية له، والقطعة صارت أمامنا، وثمنها يعود إليه */
  take_back: {
    label: "إرجاع قطعة بعد التسليم",
    permissions: ["shipments.resolve"],
    from: ["delivered"],
    position: "current",
    needs: "note",
    within: "amounts",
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
