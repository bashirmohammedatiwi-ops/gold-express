import { DELIVERED_STATUSES, FEE_SOURCE_LABELS, type Shipment } from "@dahab/shared";
import { MapPin } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** كعب الوصل: ما يُقبض من الزبون، ثم أين يذهب. الأجرة كلها للشركة والباقي للتاجر */
export function MoneyStub({
  shipment: { status, codAmount, fee, feePaid, pricing, merchantName, merchantId },
}: {
  shipment: Shipment;
}) {
  if (codAmount === null) {
    return <p className="text-muted">المبلغ يظهر بعد عدّ نقد المندوب، لأنك من يعدّه أو يشهد عليه.</p>;
  }
  if (feePaid !== null) {
    return (
      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-muted">قُبض من الزبون</span>
          <span className="figure text-3xl">{formatNumber(feePaid)}</span>
        </p>
        <p className="text-muted">أجرة التوصيل وحدها، فلم يأخذ الشحنة. وهي للشركة كلها.</p>
      </div>
    );
  }
  const wasPaid = DELIVERED_STATUSES.some((code) => code === status);
  const due = fee === null ? null : codAmount - fee;
  return (
    <div className="flex flex-col gap-3">
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-muted">
          {codAmount === 0
            ? "مدفوعة، لا يُقبض شيء"
            : wasPaid
              ? "قُبض من الزبون (د.ع)"
              : "من الزبون (د.ع)"}
        </span>
        <span className="figure text-3xl">{formatNumber(codAmount)}</span>
      </p>
      {fee === null || due === null ? (
        <p className="flex items-center gap-2 text-muted">
          <MapPin aria-hidden className="size-4.5" />
          تُحسب الأجرة بعد تحديد المنطقة.
        </p>
      ) : (
        <>
          {due > 0 && (
            <div aria-hidden className="flex h-2.5 gap-0.5 overflow-hidden rounded-full">
              <span className="bg-good" style={{ flexGrow: due }} />
              <span className="bg-gold" style={{ flexGrow: fee }} />
            </div>
          )}
          <Share mark="bg-good" value={due}>
            {due < 0 ? "على" : "مستحق"}{" "}
            <Link href={`/merchants/${merchantId}`} className={textLink}>
              {merchantName}
            </Link>
          </Share>
          <Share mark="bg-gold" value={fee}>
            أجرة الشركة
            {pricing && (
              <span className="block text-xs text-muted">
                {pricing.agreementId === null ? (
                  FEE_SOURCE_LABELS[pricing.source]
                ) : (
                  <Link href={`/agreements/${pricing.agreementId}`} className={textLink}>
                    {FEE_SOURCE_LABELS[pricing.source]}
                  </Link>
                )}
              </span>
            )}
          </Share>
        </>
      )}
    </div>
  );
}

function Share({ mark, value, children }: { mark: string; value: number; children: ReactNode }) {
  return (
    <p className="flex items-center gap-2.5">
      <span aria-hidden className={`size-2 rotate-45 ${mark}`} />
      <span className="flex-1">{children}</span>
      <span className="font-semibold tabular-nums">{formatNumber(Math.abs(value))}</span>
    </p>
  );
}
