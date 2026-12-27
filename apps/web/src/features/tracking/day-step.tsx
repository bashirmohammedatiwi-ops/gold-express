import { trackDay } from "@dahab/shared";
import { CalendarClock } from "lucide-react";
import { useState } from "react";
import { Button, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { TrackFrame } from "./track-frame";
import { type TrackProps, useStep, useTrackAction } from "./use-tracking";

/** يؤجلها ضمن الأيام المسموحة. الضغطة على اليوم هي القرار */
export function DayStep({ token, shipment }: TrackProps) {
  const { home } = useStep();
  // اختيار اليوم نفسه بعد انقطاع لا يُحسب مرتين
  const [requestId] = useState(() => crypto.randomUUID());
  const choose = useTrackAction(
    token,
    (day: string) => api(`/track/${token}/day`, { method: "POST", body: { requestId, day } }),
    home,
  );
  return (
    <TrackFrame
      shopName={shipment.shopName}
      title="أي يوم يناسبك؟"
      below="اضغط اليوم، ونؤكده لك هنا"
      footer={
        <Button variant="secondary" size="main" onClick={home}>
          يبقى كما هو
        </Button>
      }
    >
      <section className="flex flex-col gap-3 rounded-panel bg-panel p-4.5 shadow-ticket">
        {shipment.days.map((day) => (
          <Button
            key={day}
            variant="secondary"
            size="main"
            disabled={choose.isPending}
            onClick={() => choose.mutate(day)}
          >
            <CalendarClock aria-hidden className="size-5" />
            {trackDay(day)}
          </Button>
        ))}
        <FormError error={choose.error} />
      </section>
    </TrackFrame>
  );
}
