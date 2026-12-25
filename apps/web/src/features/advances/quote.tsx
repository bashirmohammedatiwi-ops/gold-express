import type { AdvanceQuote } from "@dahab/shared";
import type { ReactNode } from "react";
import { Lines, More, Notice } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** السقف الآن وكيف حُسب. most حد هذا التاجر، وقد يكون أقل من المحسوب */
export function Quote({
  quote,
  most,
  children,
}: {
  quote: AdvanceQuote;
  most: number | null;
  children?: ReactNode;
}) {
  const allowed = most === null ? quote.ceiling : Math.min(most, quote.ceiling);
  return (
    <div className="flex flex-col gap-2">
      <Notice tone={allowed > 0 ? "good" : "warn"}>
        <b>المسموح الآن: {formatNumber(allowed)} د.ع</b>
      </Notice>
      {children}
      <More label="كيف حُسب السقف">
        <Lines items={linesOf(quote, most)} />
      </More>
    </div>
  );
}

function linesOf(quote: AdvanceQuote, most: number | null): [string, string][] {
  const lines: [string, string][] = [
    ["سُلّمت بإثبات ولم يصل مالها", formatNumber(quote.proven)],
    ["سُلّمت بلا إثبات كامل", formatNumber(quote.unproven)],
    [`قيد التوصيل، يُحسب منه ${formatNumber(quote.transitShare)}%`, formatNumber(quote.inTransit)],
    ["أجور هذه الشحنات", formatNumber(quote.fees)],
    ["ما عليه", formatNumber(quote.owes)],
    ["الراجع في آخر 90 يوماً", `${formatNumber(quote.returnRate)}%`],
    ["السقف المحسوب", formatNumber(quote.ceiling)],
  ];
  if (most !== null) lines.push(["أعلى سلفة حددتها الإدارة له", formatNumber(most)]);
  return lines;
}
