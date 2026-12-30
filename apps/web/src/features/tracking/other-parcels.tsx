import { parcelText, type Tracking } from "@dahab/shared";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";

/** طلبه في أكثر من طرد: أي طرد هذا، وأين البقية. قد يصل بعضها قبل بعض، ومبلغ كل منها وحده */
export function OtherParcels({
  shipment: { parcel, siblings },
}: {
  shipment: Pick<Tracking, "parcel" | "siblings">;
}) {
  if (!parcel) return null;
  return (
    <section className="card px-4.5">
      <h2 className="pt-3.5 text-lg">هذا {parcelText(parcel)} من طلبك</h2>
      <p className="pb-2 text-sm text-muted">مبلغ كل طرد وحده، وقد يصل بعضها قبل بعض</p>
      <ul className="divide-y divide-line border-t border-line">
        {siblings.map(({ no, title, token }) => (
          <li key={token}>
            <Link
              href={`/t/${token}`}
              className="flex min-h-14 items-center justify-between gap-3 py-3"
            >
              <span className="min-w-0">
                <b>الطرد {no}</b> <span className="text-muted">{title}</span>
              </span>
              <ChevronLeft aria-hidden className="size-5 shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
