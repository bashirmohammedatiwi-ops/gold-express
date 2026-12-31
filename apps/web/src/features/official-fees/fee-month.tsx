import { type OfficialFeeMonth, officialFeeTotals } from "@dahab/shared";
import { BigAmount, Lines, Notice, WorkPanel } from "@/components/ui";
import { formatMonth, formatNumber } from "@/lib/format";

export function FeeMonth({ month }: { month: OfficialFeeMonth }) {
  const { owed, left } = officialFeeTotals(month);
  return (
    <WorkPanel>
      <BigAmount label={`يبقى لنا من أجور ${formatMonth(month.month)}`}>
        <Dinars amount={left} />
      </BigAmount>
      {month.due.length === 0 && month.delivered > 0 && (
        <Notice tone="neutral">لا رسم يسري في هذا الشهر.</Notice>
      )}
      <Lines
        items={[
          ["الشحنات المسلّمة", formatNumber(month.delivered)],
          ["أجور التسليم", <Dinars key="أجور التسليم" amount={month.revenue} />],
          ...month.due.map(
            ({ name, amount }) => [name, <Dinars key={name} amount={amount} />] as const,
          ),
          // رسم واحد هو مجموعها
          ...(month.due.length === 1
            ? []
            : [["مجموع الرسوم", <Dinars key="مجموع الرسوم" amount={owed} />] as const]),
          [
            "دُفع في هذا الشهر من المصروفات",
            <Dinars key="دُفع في هذا الشهر من المصروفات" amount={month.paid} />,
          ],
        ]}
      />
      <p className="text-muted">
        المدفوع هو مصروفات بند «رسوم ومعاملات»، وقد يكون عن شهر قبله. ولا تدخل هنا الرواتب ولا بقية
        المصروفات.
      </p>
    </WorkPanel>
  );
}

/** الرقم هو ما يُقرأ، والعملة بجانبه أصغر */
const Dinars = ({ amount }: { amount: number }) => (
  <>
    {formatNumber(amount)} <span className="font-sans text-sm font-normal text-muted">د.ع</span>
  </>
);
