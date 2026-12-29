import {
  ATTEMPT_SUCCESS_LABEL,
  attemptSuccess,
  can,
  type Overview,
  TODAY_PROGRESS_LABEL,
  todayProgress,
} from "@dahab/shared";
import { Headline } from "@/components/ui";
import { formatNumber, formatShare } from "@/lib/format";
import { useMe } from "@/lib/queries";

/** يوم الفرع في رقم واحد: كم سُلّم مما خرج */
export function BranchHeadline({ data, branchId }: { data: Overview; branchId: number }) {
  const mayRead = can(useMe(), "shipments.read");
  const { now, flow, previous } = data;
  const at = `atBranchId=${branchId}`;
  return (
    <Headline
      value={formatNumber(flow.deliveredOfOut)}
      label={`سُلّمت من ${formatNumber(flow.outForDelivery)} خرجت اليوم`}
      figures={[
        {
          label: TODAY_PROGRESS_LABEL,
          value: formatShare(todayProgress(flow)),
          note: `أمس ${formatShare(todayProgress(previous))}`,
        },
        {
          label: ATTEMPT_SUCCESS_LABEL,
          value: formatShare(attemptSuccess(flow)),
          note: `أمس ${formatShare(attemptSuccess(previous))}`,
        },
        {
          label: "في المخزن",
          value: formatNumber(now.atWarehouse),
          note: "شحنة",
          ...(mayRead ? { href: `/shipments?status=at_warehouse&${at}` } : {}),
        },
      ]}
    />
  );
}
