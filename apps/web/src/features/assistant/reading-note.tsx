import { CHANGES, type TicketReading } from "@dahab/shared";
import { Sparkles } from "lucide-react";
import { ChangeValues } from "@/features/changes/change-card";

const STATES = {
  proposed: "ينتظر تأكيد التاجر من تطبيقه",
  sent: "أكده التاجر",
  dropped: "تركه التاجر",
} as const;

/** ملخص المساعد تحت النص الأصلي، ولا يحل محله */
export function ReadingNote({ reading }: { reading: TicketReading }) {
  const { summary, nextStep, change } = reading;
  return (
    <section aria-label="قراءة المساعد" className="grid gap-1.5 rounded-panel bg-sand p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-muted">
        <Sparkles aria-hidden className="size-4" />
        لخصها المساعد
      </p>
      <p className="wrap-anywhere">{summary}</p>
      {nextStep && (
        <p className="wrap-anywhere">
          <b>الخطوة التالية:</b> {nextStep}
        </p>
      )}
      {change && (
        <div className="border-t border-line pt-2">
          <p className="font-semibold">
            جهّز: {CHANGES[change.kind]}، {STATES[change.state]}
          </p>
          <ChangeValues {...change} />
        </div>
      )}
    </section>
  );
}
