import type { OwnHandoverRow } from "@dahab/shared";
import { Bike, PackageOpen } from "lucide-react";
import { ButtonLink, Callout } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** كشف ينتظر كلمته: ما عدّه المندوب، أو رواجع وصلته */
export function ConfirmAsk({ row, isFirst }: { row: OwnHandoverRow; isFirst: boolean }) {
  const isPickup = row.kind === "pickup";
  return (
    <Callout
      icon={isPickup ? Bike : PackageOpen}
      title={
        isPickup
          ? `عدّ المندوب ${formatNumber(row.count)}. هل هو صحيح؟`
          : `رجع إليك ${formatNumber(row.count)}. هل وصلتك؟`
      }
      detail={[row.courierName ? `المندوب ${row.courierName}` : "تستلمها من فرعنا", row.storeName]
        .filter(Boolean)
        .join("، ")}
      actions={
        <ButtonLink variant={isFirst ? "gold" : "primary"} href={`/handover/${row.id}`}>
          {isPickup ? "راجع وأكّد" : "افتحها وأكّد"}
        </ButtonLink>
      }
    />
  );
}
