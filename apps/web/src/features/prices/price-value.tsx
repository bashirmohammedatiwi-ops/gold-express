import type { Price } from "@dahab/shared";
import { Badge } from "@/components/ui";
import { formatDate, formatNumber } from "@/lib/format";

/** خانة السعر: وجهة، ومن أي فرع */
export type PriceCell = Pick<Price, "governorate" | "isCenter" | "originBranchId">;

export const isUpcoming = (effectiveFrom: string): boolean =>
  Date.parse(effectiveFrom) > Date.now();

export const pricesOf = (prices: Price[], cell: PriceCell): Price[] =>
  prices.filter(
    (price) =>
      price.governorate === cell.governorate &&
      price.isCenter === cell.isCenter &&
      price.originBranchId === cell.originBranchId,
  );

export const currentFee = (prices: Price[]): number | null =>
  prices.find((price) => !isUpcoming(price.effectiveFrom))?.fee ?? null;

/** السعر الساري، وتحته ما سيتغير ومتى */
export function PriceValue({ prices, missing }: { prices: Price[]; missing: string }) {
  const fee = currentFee(prices);
  return (
    <>
      {fee === null ? (
        <span className="text-xs text-muted">{missing}</span>
      ) : (
        <span className="font-semibold tabular-nums">{formatNumber(fee)}</span>
      )}
      {prices
        .filter((price) => isUpcoming(price.effectiveFrom))
        .map((price) => (
          <span key={price.id} className="block">
            <Badge tone="warn">
              {price.fee === null ? "ينتهي" : formatNumber(price.fee)} من{" "}
              {formatDate(price.effectiveFrom)}
            </Badge>
          </span>
        ))}
    </>
  );
}
