import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { Button, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { formatNumber, formatWeekday } from "@/lib/format";
import { useTrackAction } from "./use-tracking";

/** يؤجلها ضمن الأيام المسموحة. الضغطة على اليوم هي القرار */
export function DayChoice({
  token,
  days,
  isToday,
}: {
  token: string;
  days: readonly string[];
  isToday: boolean;
}) {
  const [isOpen, setOpen] = useState(false);
  // اختيار اليوم نفسه بعد انقطاع لا يُحسب مرتين
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const choose = useTrackAction(
    token,
    (day: string) => api(`/track/${token}/day`, { method: "POST", body: { requestId, day } }),
    () => {
      setRequestId(crypto.randomUUID());
      setOpen(false);
    },
  );
  if (!isOpen) {
    return (
      <Button variant="secondary" size="main" onClick={() => setOpen(true)}>
        <CalendarClock aria-hidden className="size-5" />
        {isToday ? "اليوم لا يناسبني" : "غيّر الموعد"}
      </Button>
    );
  }
  return (
    <section className="card flex flex-col gap-3 p-4.5">
      <h2 className="text-lg">أي يوم يناسبك؟</h2>
      <div className="grid grid-cols-3 gap-2.5">
        {days.map((day) => (
          <button
            key={day}
            type="button"
            disabled={choose.isPending}
            onClick={() => choose.mutate(day)}
            className="min-h-14.5 rounded-control border border-control-line bg-panel px-1 py-2 font-bold text-link hover:bg-sand disabled:opacity-55"
          >
            {formatWeekday(day)}
            <span className="block text-sm font-normal text-muted">
              {formatNumber(Number(day.slice(5, 7)))}/{formatNumber(Number(day.slice(8)))}
            </span>
          </button>
        ))}
      </div>
      <FormError error={choose.error} />
      <Button variant="quiet" onClick={() => setOpen(false)}>
        يبقى كما هو
      </Button>
    </section>
  );
}
