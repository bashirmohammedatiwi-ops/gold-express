import { type ParcelPlace, parcelText, type Sibling } from "@dahab/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { Notice, textLink } from "@/components/ui";

interface OfOrder {
  parcel: ParcelPlace | null;
  siblings: readonly Sibling[];
}

/** واحدة من طلب: أيها هي، وأين كل طرد معها. لما أُرسل وحده لا شيء */
export function OrderParcels({
  shipment,
  href,
  print,
  total,
}: {
  shipment: OfOrder;
  /** إلى أين يُفتح كل طرد: شاشتنا، أو شاشة التاجر */
  href: (number: string) => string;
  /** ملصقاتها كلها معاً، لمن له أن يطبعها الآن */
  print?: ReactNode;
  /** كم منها كلها، لمن يهمه الطلب لا الطرد */
  total?: ReactNode;
}) {
  const { parcel, siblings } = shipment;
  if (!parcel) return null;
  return (
    <Notice tone="brand">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <b className="block">{parcelText(parcel)} من طلب واحد، والأجرة واحدة</b>
          <ul className="flex flex-wrap gap-x-5 gap-y-1">
            {siblings.map(({ number, no, title }) => (
              <li key={number}>
                الطرد {no}:{" "}
                <Link href={href(number)} className={textLink}>
                  <bdi dir="ltr" className="tabular-nums">
                    {number}
                  </bdi>
                </Link>
                ، {title}
              </li>
            ))}
          </ul>
          {total && <p>{total}</p>}
        </div>
        {print}
      </div>
    </Notice>
  );
}
