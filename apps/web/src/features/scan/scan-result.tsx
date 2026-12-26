import { Check, ScanBarcode, X } from "lucide-react";
import type { ScanShown } from "./use-scanner";

/** لون الشاشة كلها بعد كل مسحة */
export const surfaceOf = (last: ScanShown | undefined): string =>
  !last ? "bg-hero" : last.ok ? "bg-[#0f6b45]" : "bg-[#b0271d]";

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
  const Icon = last.ok ? Check : X;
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
