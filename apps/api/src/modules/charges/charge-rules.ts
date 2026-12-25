/**
 * ما يحق لكل شخص في التحميل. القرار الأول من فوق الفرع، وعلى المدير من الإدارة العامة، والنهائي من الإدارة العامة،
 * ولا ينظر أحد فيما فتحه أو قرره. وموافقة الموظف يسجلها هو، أو من لم يقرر ومعه ورقة وقّعها.
 */
import { type ChargeStep, can, type Permission } from "@dahab/shared";
import type { Actor } from "../../lib/actor.ts";
import type { ChargeRow } from "./charge-file.ts";

export const CHARGE_READERS = [
  "differences.decide",
  "cash.receive",
  "money.read",
] as const satisfies Permission[];

export function chargeStepsFor(actor: Actor, row: ChargeRow): ChargeStep[] {
  const isSubject = actor.id === row.userId;
  const decides = can(actor, "differences.decide") && !isSubject;
  const speaks = isSubject || decides;
  const outranks = row.isAboutManager ? actor.scope === "company" : actor.scope !== "branch";
  const isAbove = decides && outranks && actor.id !== row.openedBy;
  const isTop = isAbove && actor.scope === "company" && actor.id !== row.decidedBy;
  const consents =
    isSubject || (decides && actor.id !== row.decidedBy && actor.id !== row.reviewedBy);
  const handlesCash = can(actor, "cash.receive") && !isSubject;
  const steps = ((): [ChargeStep, boolean][] => {
    switch (row.stage) {
      case "reply":
        return [
          ["reply", speaks],
          ["drop", isAbove],
        ];
      case "decision":
        return [
          ["decide", isAbove],
          ["drop", isAbove],
          ["reply", speaks],
        ];
      case "objection":
        return [
          ["agree", consents],
          ["object", speaks && row.dueAt !== null && row.dueAt > new Date()],
        ];
      case "review":
        return [
          ["review", isTop],
          ["drop", isTop],
        ];
      case "consent":
        return [
          ["agree", consents],
          ["rule", isTop],
          ["drop", isTop],
        ];
      case "instalments":
        return [
          ["pay", handlesCash],
          ["deduct", handlesCash],
        ];
      case "refund":
        return [["refund", handlesCash]];
      case "settled":
      case "dropped":
        return [];
    }
  })();
  return steps.filter(([, allowed]) => allowed).map(([step]) => step);
}
