import type { AgreementImpact } from "@dahab/shared";
import { Badge, Panel, PanelTitle } from "@/components/ui";
import { formatNumber } from "@/lib/format";

/** ما يراه صاحب القرار قبل الموافقة: أثر الاتفاق على شحنات التاجر في آخر 30 يوماً */
export function ImpactPanel({ impact }: { impact: AgreementImpact }) {
  const { shipments, before, after, general, atFloor } = impact;
  return (
    <Panel>
      <PanelTitle aside={impact.needsCompany && <Badge tone="warn">تحت الحد</Badge>}>
        أثره
      </PanelTitle>
      <dl className="flex flex-col gap-3 p-5">
        <Row label="مناطق يشملها" value={formatNumber(impact.coveredAreas)} />
        <Row label="منها مناطق ترتفع أجرتها عليه" value={formatNumber(impact.raisedAreas)} />
        {impact.raisesReturnFee && <Row label="أجرة الراجع" value="ترتفع" />}
      </dl>
      <div className="border-t border-line p-5">
        {shipments === 0 ? (
          <p className="text-muted">لا شحنات له على هذه المناطق في آخر 30 يوماً، فلا أثر يُقاس.</p>
        ) : (
          <dl className="flex flex-col gap-3">
            <p className="text-xs text-muted">
              لو سرى على شحناته في آخر 30 يوماً، وعددها {formatNumber(shipments)} (د.ع):
            </p>
            <Row label="أجورها بأسعاره الحالية" value={formatNumber(before)} />
            <Row label="بهذا الاتفاق" value={formatNumber(after)} strong />
            {atFloor !== null && (
              <Row label="لو كان بأقل سعر مسموح" value={formatNumber(atFloor)} />
            )}
            <Row label="بالسعر العام" value={formatNumber(general)} />
            <Row
              label={after < before ? "ينقص على الشركة" : "يزيد للشركة"}
              value={formatNumber(Math.abs(after - before))}
              strong
            />
          </dl>
        )}
      </div>
    </Panel>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className={strong ? "font-semibold" : "text-muted"}>{label}</dt>
      <dd className={strong ? "figure" : "tabular-nums"}>{value}</dd>
    </div>
  );
}
