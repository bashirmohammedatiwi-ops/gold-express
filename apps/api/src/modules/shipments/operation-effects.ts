/** أثر كل عملية: على الشحنة، وعلى خطها الزمني */

import {
  type ComesBack,
  daysBetween,
  type FailureReason,
  type Operation,
  type operationBody,
  postponedSoFar,
  targetBranch,
  type Workplace,
} from "@dahab/shared";
import type { z } from "zod";
import type { trips } from "../../db/schema/index.ts";
import type { Actor } from "../../lib/actor.ts";
import type { AmountRow } from "../amounts/amount-file.ts";
import { type GivenReason, NO_REASON } from "../reasons/reason-of.ts";
import { hasResult, type ShipmentPatch, type ShipmentRow } from "./shipment-row.ts";

/** الطلب الذي يصل من صفحة الشحنة أو من قسم آخر، مثل محطة المسح */
export type OperationInput = Omit<
  z.output<typeof operationBody>,
  "requestId" | "operation" | "courierId" | "feePaid"
> & {
  operation: Operation;
  /** الأجرة كلها، أو ما دفعه منها فعلاً كما كتبه المندوب */
  feePaid?: number | boolean | undefined;
  tripId?: number | undefined;
  /** قالها الزبون أو التاجر في اتصال مسجل، فيُؤكد الراجع بلا انتظار بقية الزيارات */
  isAnswered?: boolean | undefined;
  /** سجلها المندوب بلا إنترنت، ووصلت الآن */
  offline?: OfflineRecord | undefined;
};
export interface OfflineRecord {
  happenedAt: Date;
  /** ساعة آخر قائمة كانت في هاتفه */
  knownAt: Date;
  /** سمع موافقة التاجر بالهاتف بعد تلك القائمة */
  heardAt?: Date | null;
}

/** كل ما تحتاجه العملية غير الشحنة نفسها */
export interface Step {
  actor: Actor;
  /** من تصير الشحنة بعهدته. هو المنفذ نفسه، أو مندوب يسجل له موظف الفرع */
  courier: Pick<Actor, "id" | "fullName">;
  input: OperationInput;
  /** سبب عدم التسليم أو التأجيل من قائمة الإدارة */
  reason: GivenReason;
  now: Date;
  /** للتحميل والوصول والإنزال */
  trip: typeof trips.$inferSelect | null;
  /** لما حدوده إعداد لكل فرع: المواعيد، وتأكيد الراجع */
  place: Workplace | null;
  /** للتسليم فقط: يوم المندوب لم يبدأ أو أُقفل. يُقبل ويصل المشرف */
  isOffHours: boolean;
  /** بماذا ثبت التسليم. null لما لا يحتاج إثباتاً */
  proof: string | null;
  /** للتسليم فقط: ما يستلمه المندوب من الزبون، بموافقة التاجر */
  back: ComesBack | null;
  /** لما لم يُسلَّم: وافق التاجر على ما طلبه الزبون، ولم يعد إليه المندوب */
  isPromised: boolean;
  feePaid: FeePaid;
}

/** أجرة التوصيل ممن رفضها. now ما دُفع في هذه النتيجة، وbefore سُجلت في نتيجة قبلها تُصحح الآن */
export interface FeePaid {
  now: number | null;
  before: boolean;
}

/** شركة توصيل استلمتها، ورقمها في نظامها إن أعطته */
export interface Carrier {
  id: number;
  name: string;
  number: string | null;
}

/** ما يحتاجه الموعد وحده، ولا يهم من طلبه */
export type DateStep = Pick<Step, "input" | "now" | "place">;

/** ما يُنسى عندما تخرج الشحنة من عهدة المندوب أو تبدأ خروجاً جديداً */
const NOTHING_KEPT = {
  notReachedAt: null,
  notReachedDays: 0,
  keptAt: null,
  shownAt: null,
  keepExtendedAt: null,
  returnDecidedAt: null,
} as const;
const NO_ONE = { holderUserId: null, holderName: null, stationId: null, bagId: null } as const;
const NO_CARRIER = { carrierId: null, carrierName: null } as const;

export const LOST = {
  ...NO_ONE,
  ...NOTHING_KEPT,
  status: "lost",
  holderType: "none",
  nextBranchId: null,
  tripId: null,
  plannedCourierId: null,
} as const satisfies ShipmentPatch;

/** في مخزن الفرع الذي وجدها، ولا يُعرف في أي محطة */
export const FOUND = {
  ...NO_ONE,
  ...NO_CARRIER,
  status: "at_warehouse",
  holderType: "branch",
} as const satisfies ShipmentPatch;
/** أُدخلت خطأ وتراجع عنها من أدخلها. وصلها يُكتب من جديد برقمه، فلا يبقى الرقم عليها */
export const NOT_ENTERED = {
  ...NO_ONE,
  status: "cancelled",
  holderType: "merchant",
  plannedCourierId: null,
  reference: null,
} as const satisfies ShipmentPatch;
export const RETURNING = {
  direction: "return",
  postponedTo: null,
  plannedCourierId: null,
} as const satisfies ShipmentPatch;

/** ما زال مع المندوب يعود معه، وما في المخزن يبدأ رجوعه */
export const returnDecided = (row: ShipmentRow, now: Date): ShipmentPatch =>
  row.status === "out_for_delivery" ? { returnDecidedAt: now } : RETURNING;

const newVisit = (row: ShipmentRow, now: Date) =>
  ({
    attempts: row.attempts + 1,
    listedAt: now,
    notReachedAt: null,
    attemptFailedAt: null,
    ...NO_REASON,
    postponedTo: null,
    // مسحها ليبقيها معه أمس، واليوم لها نتيجة جديدة
    shownAt: null,
  }) as const satisfies ShipmentPatch;

/** زيارة لم تُحسب، لأنه لم يصل إليها أو لم يصل رمزها، ثم جاءت نتيجتها */
const visitedNow = (row: ShipmentRow) => ({
  attempts: row.attempts + (row.notReachedAt || row.failureReason === "no_code" ? 1 : 0),
  notReachedAt: null,
  notReachedDays: 0,
});

const goneOut = (row: ShipmentRow, now: Date) =>
  ({
    ...NOTHING_KEPT,
    ...newVisit(row, now),
    status: "out_for_delivery",
    stationId: null,
    bagId: null,
    plannedCourierId: null,
    wentOutAt: now,
  }) as const satisfies ShipmentPatch;

/** أكدت الشركة أنها استلمتها. عهدتها عليها من الآن، ونتيجتها تأتي منها */
export const takenBy = (row: ShipmentRow, carrier: Carrier, now: Date): ShipmentPatch => ({
  ...goneOut(row, now),
  holderType: "carrier",
  holderUserId: null,
  holderName: carrier.name,
  courierId: null,
  courierName: null,
  carrierId: carrier.id,
  carrierName: carrier.name,
  carrierNumber: carrier.number ?? row.carrierNumber,
});

/** ما يتغير في الشحنة مع كل عملية. الشروط فُحصت قبله في refusal */
export function patchFor(row: ShipmentRow, step: Step): ShipmentPatch {
  const { actor, courier, input, now, trip } = step;
  const held = {
    holderType: "courier",
    holderUserId: courier.id,
    holderName: courier.fullName,
    stationId: null,
  } as const;
  const stored = { ...FOUND, stationId: actor.stationId };
  const visited = visitedNow(row);
  const freshVisit = newVisit(row, now);

  switch (input.operation) {
    case "cancel":
      return { status: "cancelled" };
    case "pick_up":
      return { ...held, status: "picked_up" };
    case "warehouse_in":
    case "unload":
      return { ...stored, tripId: null, nextBranchId: null };
    case "back_to_warehouse":
      return {
        ...stored,
        ...NOTHING_KEPT,
        direction: row.returnDecidedAt ? "return" : row.direction,
      };
    case "load_transfer":
      return {
        ...held,
        status: "in_transit",
        nextBranchId: trip?.toBranchId ?? targetBranch(row),
        tripId: trip?.id ?? null,
        plannedCourierId: null,
      };
    case "arrive":
      if (row.nextBranchId === null) throw new Error(`${row.number} is in transit to nowhere`);
      return { ...stored, currentBranchId: row.nextBranchId, nextBranchId: null, tripId: null };
    case "go_out":
      return {
        ...goneOut(row, now),
        ...held,
        courierId: courier.id,
        courierName: courier.fullName,
      };
    case "start_visit":
      return freshVisit;
    case "hand_over":
      return {
        ...held,
        courierId: courier.id,
        courierName: courier.fullName,
        // ما لم يُزر بعد يدخل قائمة من أخذها الآن، ولو بدأ يومه بعد خروجها
        ...(!hasResult(row) && { listedAt: now }),
        keptAt: null,
        shownAt: null,
      };
    case "deliver":
    case "force_deliver":
      return {
        ...deliveredNow(row),
        status: step.back ? "partially_delivered" : "delivered",
        wasForced: input.operation === "force_deliver",
        offHoursAt: step.isOffHours ? now : null,
      };
    case "fail_attempt":
      return {
        ...visited,
        // لم يفشل الزبون ولا المندوب، فلا تُحسب زيارة
        ...(input.reason === "no_code" && { attempts: Math.max(0, visited.attempts - 1) }),
        ...step.reason,
        ...(input.reason === "address_problem" ? { addressFailedAt: now } : {}),
        ...returnAfter(step),
        postponedTo: null,
        attemptFailedAt: row.attemptFailedAt ?? now,
      };
    case "postpone":
      return {
        ...visited,
        postponedTo: input.postponedTo,
        postponedDays: postponedDaysWith(row, step),
        ...step.reason,
        ...returnAfter(step),
        attemptFailedAt: row.attemptFailedAt ?? now,
      };
    case "set_date":
      return newDate(row, step);
    case "not_reached":
      return {
        attempts: Math.max(0, row.attempts - 1),
        notReachedAt: now,
        notReachedDays: row.notReachedDays + 1,
      };
    case "keep":
      return { keptAt: now };
    case "extend_keep":
      return { keepExtendedAt: now };
    case "report_missing":
      return { shownAt: null };
    case "confirm_return":
      return returnDecided(row, now);
    case "resend":
      return { direction: "forward", ...NO_REASON };
    case "return_to_merchant":
      return { ...NO_ONE, status: "returned", holderType: "merchant" };
    case "declare_lost":
      return LOST;
    case "correct_delivery":
      return {
        status: "out_for_delivery",
        ...(row.carrierId === null
          ? { holderType: "courier", holderUserId: row.courierId, holderName: row.courierName }
          : { holderType: "carrier", holderName: row.carrierName }),
        wasForced: false,
        offHoursAt: null,
      };
    case "cancel_delivery":
      return { ...stored, wasForced: false, offHoursAt: null };
    // لكل منهما أثره في دالة قسمه: takenBy وtakePieceBack
    case "give_to_carrier":
    case "take_back":
      throw new Error(`${input.operation} on ${row.number} has its own path`);
    case "explain_off_hours":
      return { offHoursAt: null };
    case "recover":
      return stored;
  }
}

/** يتأكد راجعها من عند الزبون: أوقفها التاجر، أو دفع الزبون أجرتها ورفضها */
function returnAfter({ input, now, feePaid }: Step): ShipmentPatch {
  if (input.reason === "stopped_by_merchant" || feePaid.now !== null) {
    return { returnDecidedAt: now };
  }
  return feePaid.before ? { returnDecidedAt: null } : {};
}

const deliveredNow = (row: ShipmentRow) =>
  ({
    ...visitedNow(row),
    ...NO_ONE,
    ...NOTHING_KEPT,
    status: "delivered",
    wholeAmount: null,
    holderType: "customer",
    ...NO_REASON,
    postponedTo: null,
    attemptFailedAt: null,
  }) as const satisfies ShipmentPatch;

/** ما قالته شركة التوصيل عن شحنة عندها */
export type CarrierSaid =
  /** agreed ما وافق التاجر أن يرجع منها، إن سُلّم قسم */
  | { type: "deliver"; agreed: AmountRow | null }
  | { type: "start_visit" | "report_missing" | "confirm_return" }
  | { type: "fail_attempt"; reason: FailureReason }
  | { type: "postpone"; postponedTo: string };

/** أثره. لا حدود لمواعيدها ولا لزياراتها: تلك لمندوبينا، وهذه أخبار عما حدث */
export function patchSaid(
  row: ShipmentRow,
  said: CarrierSaid,
  { now, place, reason }: Pick<Step, "now" | "place" | "reason">,
): ShipmentPatch {
  switch (said.type) {
    case "deliver":
      return { ...deliveredNow(row), wasForced: false };
    case "start_visit":
      return newVisit(row, now);
    case "report_missing":
      return {};
    case "confirm_return":
      return { returnDecidedAt: now };
    case "fail_attempt":
      return {
        ...visitedNow(row),
        ...reason,
        ...(said.reason === "address_problem" && { addressFailedAt: now }),
        postponedTo: null,
        attemptFailedAt: row.attemptFailedAt ?? now,
      };
    case "postpone": {
      const { postponedTo } = said;
      return {
        ...visitedNow(row),
        postponedTo,
        postponedDays: postponedDaysWith(row, { input: { postponedTo }, place }),
        ...reason,
        attemptFailedAt: row.attemptFailedAt ?? now,
      };
    }
  }
}

function postponedDaysWith(
  row: ShipmentRow,
  {
    input: { postponedTo },
    place,
  }: Pick<DateStep, "place"> & { input: Pick<OperationInput, "postponedTo"> },
): number {
  if (!place || !postponedTo) throw new Error(`${row.number} is postponed with no date or branch`);
  return postponedSoFar(row, place.today) + daysBetween(place.today, postponedTo);
}

/** موعد من المتابعة أو من التاجر. يُقبل اليوم نفسه أيضاً، لمن قال إنه ينتظر المندوب الآن */
export const newDate = (row: ShipmentRow, step: DateStep): ShipmentPatch => ({
  postponedTo: step.input.postponedTo,
  postponedDays: postponedDaysWith(row, step),
  ...NO_REASON,
  ...(row.status === "out_for_delivery" ? withoutVisit(row, step) : { plannedCourierId: null }),
});
/** موعد بعد اليوم قبل أن يصل إليها المندوب: لا زيارة له اليوم، ولا تُحسب عليها */
const withoutVisit = (row: ShipmentRow, { input, now, place }: DateStep): ShipmentPatch =>
  hasResult(row) || input.postponedTo === place?.today
    ? {}
    : { attempts: Math.max(0, row.attempts - 1), attemptFailedAt: now };
