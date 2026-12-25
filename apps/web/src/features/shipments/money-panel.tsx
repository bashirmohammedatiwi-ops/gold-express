import { FEE_SOURCE_LABELS, type Shipment } from "@dahab/shared";
import { MapPin } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Panel, PanelTitle, textLink } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** الأجرة كلها للشركة، والباقي للتاجر */
export function MoneyPanel({
  shipment: { codAmount, fee, pricing, merchantName, merchantId },
}: {
  shipment: Shipment;
}) {
  if (codAmount === null) {
    return (
      <Panel>
        <PanelTitle>أين يذهب المبلغ (د.ع)</PanelTitle>
        <p className="p-5 text-muted">يظهر بعد عدّ نقد المندوب، لأنك من يعدّه أو يشهد عليه.</p>
      </Panel>
    );
  }
  const due = fee === null ? null : codAmount - fee;
  return (
    <Panel>
      <PanelTitle>أين يذهب المبلغ (د.ع)</PanelTitle>
      {fee === null || due === null ? (
        <p className="flex items-center gap-2 p-5 text-muted">
          <MapPin aria-hidden className="size-4.5" />
          تُحسب الأجرة بعد تحديد المنطقة.
        </p>
      ) : (
        <div className="flex flex-col gap-3 p-5">
          {due > 0 && (
            <div aria-hidden className="flex h-5 gap-0.5">
              <span className="bg-brand" style={{ flexGrow: due }} />
              <span className="bg-gold" style={{ flexGrow: fee }} />
            </div>
          )}
          <Share mark="bg-brand" value={due}>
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
          <p className="flex justify-between border-t border-line pt-3 font-semibold">
            المجموع <span className="figure text-lg">{formatNumber(codAmount)}</span>
          </p>
        </div>
      )}
    </Panel>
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
