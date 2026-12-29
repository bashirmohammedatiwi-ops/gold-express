import { outcomeOf, type ScanOutcome } from "@dahab/shared";
import { Check, CircleQuestionMark, type LucideIcon, Repeat2, ScanBarcode, X } from "lucide-react";
import type { ScanShown } from "./use-scanner";

/** لكل نتيجة لون وعلامة معاً: من لا يميز اللون يعرفها من علامتها */
const LOOKS: Record<ScanOutcome, { surface: string; icon: LucideIcon }> = {
  accepted: { surface: "bg-[#0f6b45]", icon: Check },
  refused: { surface: "bg-[#b0271d]", icon: X },
  repeated: { surface: "bg-[#7a4e00]", icon: Repeat2 },
  asked: { surface: "bg-[#7a4e00]", icon: CircleQuestionMark },
};
export const lookOf = ({ reason }: Pick<ScanShown, "reason">) => LOOKS[outcomeOf(reason)];

/** لون الشاشة كلها بعد كل مسحة */
export const surfaceOf = (last: ScanShown | undefined): string =>
  last ? lookOf(last).surface : "bg-hero";

/** الجواب بخط يُقرأ من بعيد: مكان الشحنة، أو تمام، أو سبب الرفض */
export function ResultText({
  last,
  isComplete = false,
}: {
  last: ScanShown | undefined;
  isComplete?: boolean;
}) {
  if (!last) {
    return (
      <>
        <ScanBarcode aria-hidden className="size-24" />
        <p className="figure text-3xl">امسح أول شحنة</p>
      </>
    );
  }
  const Icon = lookOf(last).icon;
  // مكان الشحنة هو ما يحتاجه الموظف. بلا مكان يكفي جواب واحد
  const answer = last.place?.name ?? (last.ok ? (isComplete ? "اكتملت" : "تمام") : last.message);
  return (
    <>
      <Icon aria-hidden className="size-24" strokeWidth={3} />
      <p className="figure text-4xl leading-snug sm:text-6xl">{answer}</p>
      <p className="text-xl">
        {answer !== last.message && <span className="block">{last.message}</span>}
        <bdi dir="ltr" className="text-on-brand-muted tabular-nums">
          {last.code}
        </bdi>
      </p>
    </>
  );
}
