import type { RemitSums } from "@dahab/shared";
import { Lines } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** المطلوب سطراً سطراً: ما في الصناديق ناقص ما يبقى في الفرع */
export const RequiredSums = ({
  sums: { boxes, own, float, payouts, flagged },
  required,
}: {
  sums: Omit<RemitSums, "own"> & { own?: number };
  required: number | null;
}) => (
  <Lines
    items={[
      ["في صناديق الفرع", formatNumber(boxes)],
      ["رصيد التشغيل", formatNumber(-float)],
      ["دفعات تجار قادمة", formatNumber(-payouts)],
      ["حركات تنتظر توضيحاً", formatNumber(-flagged)],
      ...(own === undefined ? [] : ([["في صندوقك وحدك", formatNumber(own)]] as const)),
      ...(required === null ? [] : ([["المطلوب", formatNumber(required)]] as const)),
    ]}
  />
);
