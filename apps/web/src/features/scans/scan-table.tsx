import { can, outcomeOf, SCAN_KIND_LABELS, SCAN_OUTCOME_LABELS, type ScanRow } from "@dahab/shared";
import Link from "next/link";
import { Badge, Table, type Tone, textLink } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { useMe } from "@/lib/queries";

const TONES: Record<ReturnType<typeof outcomeOf>, Tone> = {
  accepted: "good",
  refused: "bad",
  repeated: "neutral",
  asked: "warn",
};

export const ScanResult = ({ reason }: { reason: string | null }) => {
  const outcome = outcomeOf(reason);
  return <Badge tone={TONES[outcome]}>{SCAN_OUTCOME_LABELS[outcome]}</Badge>;
};

/** مسحات من أعمال كثيرة: كل واحدة ومعها عملها ومن مسحها */
export function ScanTable({
  scans,
  isAnswered,
}: {
  scans: ScanRow[];
  /** عنوان القائمة يقول نتيجتها وسببها، فلا يُعادان في كل سطر */
  isAnswered: boolean;
}) {
  const mayOpen = can(useMe(), "shipments.read");
  return (
    <Table
      head={["الرقم", ...(isAnswered ? [] : ["النتيجة", "الجواب"]), ...["العمل", "مسحها", "الوقت"]]}
    >
      {scans.map((scan) => {
        return (
          <tr key={scan.id}>
            <td>
              {mayOpen && scan.shipmentNumber ? (
                <Link
                  prefetch={false}
                  href={`/shipments/${scan.shipmentNumber}`}
                  className={textLink}
                >
                  <bdi dir="ltr" className="break-all">
                    {scan.code}
                  </bdi>
                </Link>
              ) : (
                <bdi
                  dir="ltr"
                  className="inline-block text-end font-semibold break-all sm:min-w-28"
                >
                  {scan.code}
                </bdi>
              )}
              {scan.typedReason && (
                <span className="block wrap-anywhere text-xs text-muted">
                  كُتب باليد: {scan.typedReason}
                </span>
              )}
            </td>
            {!isAnswered && (
              <>
                <td data-beside>
                  <ScanResult reason={scan.reason} />
                </td>
                <td className="wrap-anywhere">{scan.message}</td>
              </>
            )}
            <td>
              <Link prefetch={false} href={`/scans/${scan.sessionId}`} className={textLink}>
                {SCAN_KIND_LABELS[scan.kind]}
              </Link>
              {scan.subject && (
                <span className="block wrap-anywhere text-xs text-muted">{scan.subject}</span>
              )}
            </td>
            <td>{scan.actorName ?? "من فرع آخر"}</td>
            <td className="whitespace-nowrap">{formatMoment(scan.at)}</td>
          </tr>
        );
      })}
    </Table>
  );
}
