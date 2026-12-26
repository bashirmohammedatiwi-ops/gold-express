import type { Shipment } from "@dahab/shared";
import { Button, CopyButton, FormError, textLink } from "@/components/ui";
import { api } from "@/lib/api";
import { useSave } from "@/lib/queries";

/** صفحة الزبون: يرسلها الموظف إليه، ويفتحها له بعد أن يتأكد منه */
export function CustomerLink({ shipment }: { shipment: Shipment }) {
  const { number, trackingToken, isLinkStopped } = shipment;
  const reopen = useSave(() =>
    api(`/shipments/${number}/tracking-link/reopen`, { method: "POST" }),
  );
  if (trackingToken === null) return "يظهر لمن يرى المبلغ";
  const url = `${location.origin}/t/${trackingToken}`;
  return (
    <span className="flex flex-col items-start gap-2">
      <span className="flex flex-wrap items-center gap-3">
        <a href={url} target="_blank" rel="noreferrer" className={textLink}>
          افتحها
        </a>
        <CopyButton text={url} labels={{ idle: "نسخ الرابط", copied: "تم النسخ", failed: url }} />
      </span>
      {isLinkStopped && (
        <span className="flex flex-wrap items-center gap-3">
          <span className="text-bad">كُتب آخر هاتفه خطأ، فتوقف البلاغ والإيصال</span>
          <Button
            variant="secondary"
            busy={reopen.isPending}
            onClick={() => reopen.mutate(undefined)}
          >
            تأكدت منه، افتحهما
          </Button>
        </span>
      )}
      <FormError error={reopen.error} />
    </span>
  );
}
