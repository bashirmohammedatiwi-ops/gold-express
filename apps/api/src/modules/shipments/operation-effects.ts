/** أثر كل عملية: على الشحنة، وعلى خطها الزمني، وعلى أرقام اليوم */
import {
  FAILURE_REASONS,
  MAX_POSTPONE_DAYS,
  OPERATIONS,
  type Operation,
  type operationBody,
  targetBranch,
} from "@dahab/shared";
import type { z } from "zod";
import type { Tx } from "../../db/client.ts";
import type { Actor } from "../../lib/actor.ts";
import { invalidField } from "../../lib/errors.ts";
import { bumpDay } from "./branch-days.ts";
import type { ShipmentPatch, ShipmentRow } from "./shipment-row.ts";

export type OperationInput = z.output<typeof operationBody>;

/** ما يتغير في الشحنة مع كل عملية. الشروط فُحصت قبله في refusal */
export function patchFor(
  operation: Operation,
  row: ShipmentRow,
  actor: Actor,
  input: OperationInput,
): ShipmentPatch {
  const mine = {
    holderType: "courier",
    holderUserId: actor.id,
    holderName: actor.fullName,
  } as const;
  const noOne = { holderUserId: null, holderName: null, stationId: null } as const;
  const stored = {
    status: "at_warehouse",
    holderType: "branch",
    holderUserId: null,
    holderName: null,
    stationId: actor.stationId,
  } as const;

  switch (operation) {
    case "cancel":
      return { status: "cancelled" };
    case "pick_up":
      return { status: "picked_up", ...mine };
    case "warehouse_in":
    case "back_to_warehouse":
      return stored;
    case "load_transfer":
      return { status: "in_transit", nextBranchId: targetBranch(row), stationId: null, ...mine };
    case "arrive":
      return {
        ...stored,
        currentBranchId: row.nextBranchId ?? row.currentBranchId,
        nextBranchId: null,
      };
    case "go_out":
      return {
        status: "out_for_delivery",
        ...mine,
        stationId: null,
        courierId: actor.id,
        courierName: actor.fullName,
        attempts: row.attempts + 1,
        failureReason: null,
        postponedTo: null,
      };
    case "hand_over":
      return { ...mine, courierId: actor.id, courierName: actor.fullName };
    case "deliver":
    case "force_deliver":
      return {
        status: "delivered",
        holderType: "customer",
        ...noOne,
        failureReason: null,
        postponedTo: null,
      };
    case "fail_attempt":
      return { failureReason: input.reason ?? null, postponedTo: null };
    case "postpone":
      return { postponedTo: input.postponedTo ?? null, failureReason: null };
    case "confirm_return":
      return { direction: "return", postponedTo: null };
    case "resend":
      return { direction: "forward", failureReason: null };
    case "return_to_merchant":
      return { status: "returned", holderType: "merchant", ...noOne };
    case "declare_lost":
      return { status: "lost", holderType: "none", ...noOne, nextBranchId: null };
    case "correct_delivery":
      return {
        status: "out_for_delivery",
        holderType: "courier",
        holderUserId: row.courierId,
        holderName: row.courierName,
      };
  }
}

const baghdadDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Baghdad" });

export function assertInput(input: OperationInput): void {
  const { needs } = OPERATIONS[input.operation];
  if (needs === "note" && !input.note) throw invalidField("note", "اكتب السبب");
  if (needs === "reason" && !input.reason) throw invalidField("reason", "اختر سبب عدم التسليم");
  if (needs === "date") {
    const day = 86_400_000;
    const first = baghdadDay.format(Date.now() + day);
    const last = baghdadDay.format(Date.now() + MAX_POSTPONE_DAYS * day);
    if (!input.postponedTo || input.postponedTo < first || input.postponedTo > last) {
      throw invalidField("postponedTo", `اختر موعداً خلال ${MAX_POSTPONE_DAYS} أيام`);
    }
  }
}

/** تفاصيل الحدث في الخط الزمني */
export function detailsOf(
  operation: Operation,
  before: ShipmentRow,
  after: ShipmentRow,
): Record<string, unknown> | null {
  switch (operation) {
    case "deliver":
    case "force_deliver":
      return { collected: after.codAmount, courier: before.holderName };
    case "correct_delivery":
      return { reversed: after.codAmount, courier: before.courierName };
    case "hand_over":
      return { from: before.holderName };
    case "back_to_warehouse":
      return {
        from: before.holderName,
        reason: before.failureReason && FAILURE_REASONS[before.failureReason],
      };
    case "postpone":
      return { postponedTo: after.postponedTo };
    default:
      return null;
  }
}

/** أثر العملية على أرقام اليوم */
export function countOperation(tx: Tx, operation: Operation, before: ShipmentRow, now: Date) {
  const branch = before.currentBranchId;
  switch (operation) {
    case "go_out":
      return bumpDay(tx, now, branch, { out: 1 });
    case "deliver":
    case "force_deliver":
      return bumpDay(tx, now, branch, { delivered: 1, collected: before.codAmount });
    case "fail_attempt":
      // تغيير السبب في الخروج نفسه ليس فشلاً ثانياً
      return before.failureReason === null ? bumpDay(tx, now, branch, { failed: 1 }) : undefined;
    case "return_to_merchant":
      return bumpDay(tx, now, branch, { returned: 1 });
    case "correct_delivery":
      // يُطرح من يوم التسليم نفسه، فلا يظهر رقم سالب في يوم التصحيح
      return bumpDay(tx, before.statusChangedAt, branch, {
        delivered: -1,
        collected: -before.codAmount,
      });
    default:
      return undefined;
  }
}
