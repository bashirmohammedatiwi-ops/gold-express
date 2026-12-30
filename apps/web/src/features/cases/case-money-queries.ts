import { type CaseKind, problemOf } from "@dahab/shared";

// تتأثر السلفة بأي قضية مفتوحة للشحنة، حتى إن لم تُحجز مستحقاتها.
export function caseMoneyQueries(
  kind: CaseKind,
  hasShipment: boolean,
  action: "report" | "close" | "reopen",
) {
  const rule = problemOf(kind);
  const dues = rule.holdsDue && action !== "reopen";
  const advance = hasShipment || rule.stopsEarlyMoney || dues;
  if (!advance) return undefined;
  return ({ queryKey: [group, , part] }: { queryKey: readonly unknown[] }) => {
    if (group === "merchant") {
      return (
        part === "advance" ||
        (part === "early-pay" && !!(dues || rule.stopsEarlyMoney)) ||
        (part === "balance" && !!dues)
      );
    }
    if (rule.stopsEarlyMoney && group === "early-pays") return true;
    return (
      !!dues &&
      (group === "payable" ||
        group === "payout" ||
        group === "payouts" ||
        (typeof group === "string" && /^merchants\/\d+\/dues$/.test(group)))
    );
  };
}
