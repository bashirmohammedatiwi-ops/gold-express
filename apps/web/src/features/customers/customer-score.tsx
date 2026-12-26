import { SCORE_LEVELS, type CustomerScore as Score, type ScoreLevel } from "@dahab/shared";
import { Phone } from "lucide-react";

const PARTS = [
  { key: "received", label: "استلم", stroke: "stroke-ring-got", fill: "bg-ring-got" },
  { key: "refused", label: "رفض", stroke: "stroke-ring-refused", fill: "bg-ring-refused" },
  { key: "unreached", label: "لم يرد", stroke: "stroke-ring-silent", fill: "bg-ring-silent" },
] as const;
const HINTS: Partial<Record<ScoreLevel, string>> = {
  fair: "أكّد الموعد معه قبل الإرسال",
  call_first: SCORE_LEVELS.call_first,
};
const RADIUS = 40;
const ROUND = 2 * Math.PI * RADIUS;
const GAP = 3;

function ordersText(count: number): string {
  if (count === 1) return "طلب سابق واحد";
  if (count === 2) return "طلبان سابقان";
  const rest = count % 100;
  if (rest >= 3 && rest <= 10) return `${count} طلبات سابقة`;
  return rest < 3 ? `${count} طلب سابق` : `${count} طلباً سابقاً`;
}

/** ما فعله الزبون بطلباته السابقة. التاجر يقرر، والدرجة لا تمنع شيئاً */
export function CustomerScore({ score }: { score: Score }) {
  const orders = score.received + score.refused + score.unreached;
  if (orders === 0) return <p>{SCORE_LEVELS[score.level]}</p>;
  const hint = HINTS[score.level];
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        {score.grade !== null && (
          <div>
            <b
              dir="ltr"
              role="img"
              aria-label={`الدرجة ${score.grade} بالمئة`}
              className="figure block text-4xl leading-none"
            >
              {score.grade}%
            </b>
            <span className="text-xs text-muted">الأحدث يُحسب أكثر</span>
          </div>
        )}
        <div>
          {score.level !== "call_first" && (
            <b className="block text-lg">
              {score.grade !== null && "زبون "}
              {SCORE_LEVELS[score.level]}
            </b>
          )}
          <span className="text-sm text-muted">{ordersText(orders)}</span>
        </div>
      </div>
      <div className="flex items-center gap-5">
        <div className="relative size-26 shrink-0">
          <Ring score={score} orders={orders} />
          <span
            aria-hidden
            className="absolute inset-0 grid place-content-center text-center text-xs text-muted"
          >
            <b className="figure text-2xl leading-none text-ink">{score.received}</b>
            من {orders}
          </span>
        </div>
        <ul className="flex-1">
          {PARTS.map(({ key, label, fill }) => (
            <li key={key} className="flex items-center gap-2 py-1">
              <i aria-hidden className={`size-3 rounded-sm ${fill}`} />
              {label}
              <b className="ms-auto text-lg">{score[key]}</b>
            </li>
          ))}
        </ul>
      </div>
      {hint && (
        <p className="flex items-center gap-2 font-semibold text-gold-text">
          <Phone aria-hidden className="size-4" />
          {hint}
        </p>
      )}
    </div>
  );
}

/** قوس لكل نتيجة من الأعلى، وبين كل قوسين فراغ صغير */
function Ring({ score, orders }: { score: Score; orders: number }) {
  const shown = PARTS.filter(({ key }) => score[key] > 0);
  const gap = shown.length > 1 ? GAP : 0;
  return (
    <svg viewBox="0 0 100 100" aria-hidden className="size-full -rotate-90">
      {shown.map(({ key, stroke }, index) => {
        const before = shown.slice(0, index).reduce((sum, part) => sum + score[part.key], 0);
        return (
          <circle
            key={key}
            cx="50"
            cy="50"
            r={RADIUS}
            fill="none"
            strokeWidth="12"
            className={stroke}
            strokeDasharray={`${(score[key] / orders) * ROUND - gap} ${ROUND}`}
            strokeDashoffset={(-before / orders) * ROUND}
          />
        );
      })}
    </svg>
  );
}
