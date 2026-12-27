import { type OfficialFeeMonth, officialFeeTotals } from "@dahab/shared";
import { BigAmount, Lines, Notice, WorkPanel } from "@/components/ui";
import { formatMoney, formatMonth, formatNumber } from "@/lib/format";

export function FeeMonth({ month }: { month: OfficialFeeMonth }) {
  const { owed, left } = officialFeeTotals(month);
  return (
    <WorkPanel>
      <BigAmount label={`يبقى لنا من أجور ${formatMonth(month.month)}`}>
        {formatMoney(left)}
      </BigAmount>
      {month.due.length === 0 && month.delivered > 0 && (
        <Notice tone="neutral">لا رسم يسري في هذا الشهر.</Notice>
      )}
      <Lines
        items={[
          ["الشحنات المسلّمة", formatNumber(month.delivered)],
          ["أجور التسليم", formatMoney(month.revenue)],
          ...month.due.map(({ name, amount }) => [name, formatMoney(amount)] as const),
          ["مجموع الرسوم", formatMoney(owed)],
          ["دُفع في هذا الشهر من المصروفات", formatMoney(month.paid)],
        ]}
      />
      <p className="text-muted">
        المدفوع هو مصروفات بند «رسوم ومعاملات»، وقد يكون عن شهر قبله. ولا تدخل هنا الرواتب ولا بقية
        المصروفات.
      </p>
    </WorkPanel>
  );
}
