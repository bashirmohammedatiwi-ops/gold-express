"use client";

import { BAG_STATUS_LABELS, type Bag } from "@dahab/shared";
import Link from "next/link";
import { Badge, Button, Table, type Tone, textLink } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

const TONES: Record<Bag["status"], Tone> = {
  open: "warn",
  sealed: "brand",
  on_trip: "brand",
  opened: "good",
};

/** الأكياس وما يفعله بكل منها فرعه الذي خرجت منه */
export function BagTable({
  bags,
  origin,
  blocked,
  onScan,
  onUnseal,
}: {
  bags: readonly Bag[];
  /** الفرع الذي يعبّئ منه من ينظر. null: يقرأ فقط */
  origin: number | null;
  blocked: boolean;
  onScan: (kind: "bag" | "unbag", bagId: number) => void;
  onUnseal: (bagId: number) => void;
}) {
  return (
    <Table head={["الكيس", "من", "إلى", "الشحنات", "الحالة", "تاريخ الإنشاء", ""]}>
      {bags.map((bag) => {
        const edit = origin !== null && bag.fromBranchId === origin;
        return (
          <tr key={bag.id}>
            <td className="font-semibold wrap-anywhere">
              <bdi dir="ltr">{bag.code}</bdi>
            </td>
            <td>{bag.fromBranchName}</td>
            <td>{bag.toBranchName}</td>
            <td className="tabular-nums">{formatNumber(bag.count)}</td>
            <td>
              <Badge tone={TONES[bag.status]}>{BAG_STATUS_LABELS[bag.status]}</Badge>
            </td>
            <td className="whitespace-nowrap">{formatMoment(bag.createdAt)}</td>
            <td>
              <div className="flex flex-wrap justify-end gap-1">
                {bag.tripId !== null && (
                  <Link prefetch={false} href={`/trips/${bag.tripId}`} className={textLink}>
                    رحلة {bag.tripId}
                  </Link>
                )}
                {edit && bag.status === "open" && (
                  <Button
                    variant="secondary"
                    disabled={blocked}
                    onClick={() => onScan("bag", bag.id)}
                  >
                    أكمل تعبئته
                  </Button>
                )}
                {edit && bag.status === "open" && bag.count > 0 && (
                  <Button
                    variant="quiet"
                    disabled={blocked}
                    onClick={() => onScan("unbag", bag.id)}
                  >
                    أخرج منه شحنة
                  </Button>
                )}
                {edit && bag.status === "sealed" && (
                  <Button variant="quiet" disabled={blocked} onClick={() => onUnseal(bag.id)}>
                    افتحه للتعديل
                  </Button>
                )}
              </div>
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
