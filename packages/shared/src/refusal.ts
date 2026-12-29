/** هل تُنفذ العملية الآن، ومن هذا الشخص؟ وإذا لا، فلماذا */
import { can, type PermissionHolder } from "./access.ts";
import { DIRECT_OPERATIONS, OPERATIONS, type Operation } from "./operations.ts";
import type { Direction, HolderType, Status } from "./shipment.ts";

export interface ShipmentState {
  status: Status;
  direction: Direction;
  originBranchId: number;
  destinationBranchId: number | null;
  currentBranchId: number;
  nextBranchId: number | null;
  holderType: HolderType;
  holderUserId: string | null;
  /** شركة التوصيل التي هي عندها، أو سلّمتها */
  carrierId: number | null;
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
  | "nothing_to_explain"
  | "with_carrier";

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
  with_carrier: "عند شركة توصيل، ونتيجتها تُسجل من صفحة الشركة",
};

/** الفرع الذي يجب أن تصله الشحنة في اتجاهها الحالي */
export const targetBranch = (s: ShipmentState): number | null =>
  s.direction === "return" ? s.originBranchId : s.destinationBranchId;

/** من يريد تنفيذ العملية */
export interface Operator extends PermissionHolder {
  id: string;
  /** الفروع التي يعمل فيها: فرعه، أو فروع إقليمه. null لمن نطاقه الشركة كلها */
  branchIds: readonly number[] | null;
  /** مندوبون يعملون تحته، يعطيهم مما معه ويستعيده */
  team?: readonly string[];
}

/** يفعلها مندوبنا أو من يعمل عليه. ما عند شركة توصيل نتيجته منها */
const OURS_ONLY: readonly Operation[] = [
  "hand_over",
  "extend_keep",
  "force_deliver",
  "cancel_delivery",
  "take_back",
];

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
  const team = operation === "hand_over" ? (actor.team ?? []) : [];
  const isToTeam = forAnother && team.includes(courierId);
  const permissions = forAnother && !isToTeam ? (rule.onBehalf ?? []) : rule.permissions;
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

  // يعطي مما معه أو مما مع من تحته، لا مما مع زميل آخر
  const isTeams = s.holderUserId === actor.id || team.includes(s.holderUserId ?? "");
  if (isToTeam && !isTeams) return "not_holder";

  if (s.carrierId !== null && OURS_ONLY.includes(operation)) return "with_carrier";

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
