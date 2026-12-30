import type { SettlementLine, SettlementRow, SettlementSums } from "@dahab/shared";

export type BranchReview = "all" | "sent" | "missing";
export type TransferReview = BranchReview | "extra";

export const branchReview = (value: string): BranchReview =>
  value === "sent" || value === "missing" ? value : "all";

/** المبلغ المحجوب يخص نقلاً ينتظر العدّ، ولا يجوز اعتباره صفراً في الجمع. */
export const pending = (row: SettlementRow) => row.onTheWay === null || row.onTheWay > 0;

const add = (sum: number | null, amount: number | null) =>
  sum === null || amount === null ? null : sum + amount;

export const sumBranches = (rows: SettlementRow[]): SettlementSums =>
  rows.reduce<SettlementSums>(
    (sum, row) => ({
      remitted: add(sum.remitted, row.remitted),
      funded: add(sum.funded, row.funded),
      onTheWay: add(sum.onTheWay, row.onTheWay),
      missing: sum.missing + row.missing,
    }),
    { remitted: 0, funded: 0, onTheWay: 0, missing: 0 },
  );

function amounts(line: SettlementLine) {
  const fromBranch = line.kind === "remit";
  return {
    sent: (fromBranch ? line.branch : line.office)?.credit ?? null,
    arrived: (fromBranch ? line.office : line.branch)?.debit ?? null,
  };
}

/** الزيادة أمانة مستقلة، فلا تغطي نقص نقل آخر. */
export function extraReceived(line: SettlementLine) {
  const { sent, arrived } = amounts(line);
  if (!line.receivedAt || sent === null || arrived === null) return 0;
  return Math.max(0, arrived - sent);
}

export function reconcile(lines: SettlementLine[]) {
  let sent: number | null = 0;
  let arrived: number | null = 0;
  let inTransit: number | null = 0;
  let missing = 0;
  let extra = 0;
  let consistent = true;
  for (const line of lines) {
    const movement = amounts(line);
    const over = extraReceived(line);
    sent = add(sent, movement.sent);
    arrived = add(arrived, movement.arrived);
    inTransit = add(inTransit, line.onTheWay);
    missing += line.missing;
    extra += over;
    if (
      movement.sent !== null &&
      movement.arrived !== null &&
      line.onTheWay !== null &&
      movement.sent + over !== movement.arrived + line.onTheWay + line.missing
    )
      consistent = false;
  }
  const hidden = sent === null || arrived === null || inTransit === null;
  return { sent, arrived, inTransit, missing, extra, consistent: hidden ? null : consistent };
}
