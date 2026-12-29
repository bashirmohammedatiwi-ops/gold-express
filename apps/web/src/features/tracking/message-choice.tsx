import { Button, FormError } from "@/components/ui";
import { api } from "@/lib/api";
import { type TrackProps, useTrackAction } from "./use-tracking";

/** في كل رسالة رابط هذه الصفحة، فمنها يوقفها من لا يريدها. وهي مطفأة لا يظهر شيء */
export function MessageChoice({ token, shipment: { messages } }: TrackProps) {
  const save = useTrackAction(token, (stop: boolean) =>
    api(`/track/${token}/messages`, { method: "POST", body: { stop } }),
  );
  if (messages === null) return null;
  const isStopped = messages === "stopped";
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-on-brand-muted">
      <span role="status">{isStopped ? "لا نرسل إليك رسائل" : "نرسل خبر شحنتك إلى هاتفك"}</span>
      <Button
        variant="quiet"
        className="text-white! underline"
        busy={save.isPending}
        onClick={() => save.mutate(!isStopped)}
      >
        {isStopped ? "أعدها" : "أوقف الرسائل"}
      </Button>
      <FormError error={save.error} />
    </div>
  );
}
