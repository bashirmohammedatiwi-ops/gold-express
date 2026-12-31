"use client";

import {
  MESSAGE_REASONS,
  MESSAGE_STATUSES,
  type MessageStatus,
  MOMENTS,
  type PhoneMessage,
} from "@dahab/shared";
import Link from "next/link";
import { Badge, Button, Table, type Tone, textLink } from "@/components/ui";
import { formatMoment } from "@/lib/format";

const TONES: Record<MessageStatus, Tone> = {
  waiting: "warn",
  sending: "warn",
  sent: "good",
  failed: "bad",
  skipped: "neutral",
};

export const MessageTable = ({
  messages,
  onRetry,
  busy,
}: {
  messages: PhoneMessage[];
  /** بدونه لا تظهر الإعادة */
  onRetry: ((id: number) => void) | undefined;
  busy: boolean;
}) => (
  <Table head={["الرسالة", "إلى", "الحالة", "متى", ""]}>
    {messages.map((one) => (
      <tr key={one.id}>
        <td className="sm:max-w-md">
          <span className="font-semibold">
            {one.moment ? MOMENTS[one.moment].label : "إعلان للتجار"}
          </span>
          <span className="block text-xs whitespace-pre-line text-muted wrap-anywhere">
            {one.text}
          </span>
        </td>
        <td>
          <bdi dir="ltr" className="whitespace-nowrap">
            {one.phone}
          </bdi>
          <span className="block text-xs">
            {one.shipmentNumber ? (
              <Link href={`/shipments/${one.shipmentNumber}`} className={textLink}>
                الشحنة <bdi>{one.shipmentNumber}</bdi>
              </Link>
            ) : (
              one.merchantName
            )}
          </span>
        </td>
        <td>
          <Badge tone={TONES[one.status]}>{MESSAGE_STATUSES[one.status]}</Badge>
          {one.reason && (
            <span className="block pt-1 text-xs text-muted">{MESSAGE_REASONS[one.reason]}</span>
          )}
        </td>
        <td className="whitespace-nowrap">
          {one.nextAt
            ? `تخرج ${formatMoment(one.nextAt)}`
            : formatMoment(one.sentAt ?? one.createdAt)}
        </td>
        <td className="text-end">
          {one.mayRetry && onRetry && (
            <Button variant="secondary" busy={busy} onClick={() => onRetry(one.id)}>
              أعد إرسالها
            </Button>
          )}
        </td>
      </tr>
    ))}
  </Table>
);
