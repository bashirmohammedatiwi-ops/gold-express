import { Lines } from "@/components/ui";
import { formatNumber } from "@/lib/format";
import { asIs, type Say } from "./where";

/** ثلاثة أسطر بالترتيب نفسه في كل شاشة: يدفع الزبون، ثم أجرة التوصيل، ثم الصافي لك */
export function MoneyLines({
  paid,
  fee,
  say = asIs,
  net = paid === undefined || fee === undefined || fee === null ? undefined : paid - fee,
}: {
  /** undefined قبل أن يُكتب */
  paid: number | undefined;
  /** null لمن لا يرى الأجرة، وundefined قبل أن تُعرف المنطقة */
  fee: number | null | undefined;
  net?: number | null | undefined;
  say?: Say;
}) {
  const money = (amount: number) => (
    <>
      {formatNumber(amount)} <span className="text-xs font-normal text-muted">د.ع</span>
    </>
  );
  return (
    <Lines
      items={[
        ["يدفع الزبون", paid === undefined ? "…" : paid === 0 ? "مدفوع مسبقاً" : money(paid)],
        ...(fee === null
          ? []
          : ([
              ["أجرة التوصيل", fee === undefined ? "بعد اختيار المنطقة" : money(fee)],
              [
                <b key="net" className="text-ink">
                  {say("الصافي لك")}
                </b>,
                net === undefined || net === null ? (
                  "…"
                ) : (
                  <span key="amount" className={net < 0 ? "text-bad" : "figure text-xl"}>
                    {money(net)}
                  </span>
                ),
              ],
            ] as const)),
      ]}
    />
  );
}

/** ما يفاجئ التاجر إذا لم نقله قبل الحفظ */
export function MoneyWarning({
  paid,
  fee,
  say = asIs,
}: {
  paid: number;
  fee: number | null | undefined;
  say?: Say;
}) {
  if (!fee || paid >= fee) return null;
  return (
    <p className="rounded-control bg-gold-wash px-4 py-3 text-gold-text">
      {say(
        paid === 0
          ? `أجرة التوصيل ${formatNumber(fee)} تُحسب عليك، لأن الزبون لا يدفع شيئاً.`
          : `أقل من أجرة التوصيل ${formatNumber(fee)}. الفرق ${formatNumber(fee - paid)} يُحسب عليك.`,
      )}
    </p>
  );
}
