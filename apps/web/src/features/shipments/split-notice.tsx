import { type Shipment, STATUS_LABELS } from "@dahab/shared";
import Link from "next/link";
import { Notice, textLink } from "@/components/ui";

/** ما رجع من الشحنة عند تسليمها، ومن أين رجعت هذه */
export function SplitNotice({ shipment: { splitFrom, parts } }: { shipment: Shipment }) {
  return (
    <>
      {splitFrom && (
        <Notice tone="return">
          أعادها الزبون عند تسليم الشحنة <ShipmentLink number={splitFrom} />، وترجع إلى التاجر بلا
          أجرة.
        </Notice>
      )}
      {parts.map(({ number, description, status }) => (
        <Notice key={number} tone="return">
          رجع منها: {description}. رقمه <ShipmentLink number={number} />، وهو الآن:{" "}
          {STATUS_LABELS[status]}.
        </Notice>
      ))}
    </>
  );
}

const ShipmentLink = ({ number }: { number: string }) => (
  <Link href={`/shipments/${number}`} className={textLink}>
    <bdi dir="ltr" className="tabular-nums">
      {number}
    </bdi>
  </Link>
);
