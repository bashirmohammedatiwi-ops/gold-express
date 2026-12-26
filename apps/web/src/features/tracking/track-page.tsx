"use client";

import { Button } from "@/components/ui";
import { RequestError } from "@/lib/api";
import { ReceiptStep } from "./receipt-step";
import { ReportStep } from "./report-step";
import { TicketStep } from "./ticket-step";
import { TrackFrame } from "./track-frame";
import { TrackHome } from "./track-home";
import { useStep, useTracking } from "./use-tracking";

/** ما يفتحه الزبون من رابط شحنته. بلا حساب ولا تطبيق */
export function TrackPage({ token }: { token: string }) {
  const { data: shipment, error, refetch } = useTracking(token);
  const { isReporting, isReceipt, ticketId } = useStep();
  if (!shipment) return <NotYet error={error} onRetry={() => refetch()} />;

  const props = { token, shipment };
  const ticket = shipment.reports.find(({ id }) => id === ticketId);
  if (ticket) return <TicketStep {...props} ticket={ticket} />;
  if (isReporting && shipment.problems.length > 0) return <ReportStep {...props} />;
  if (isReceipt && shipment.hasReceipt) return <ReceiptStep {...props} />;
  return <TrackHome {...props} />;
}

function NotYet({ error, onRetry }: { error: Error | null; onRetry: () => void }) {
  if (!error) return <TrackFrame title="نبحث عن طلبك…" />;
  const isUnknown = error instanceof RequestError && [404, 422].includes(error.status);
  if (isUnknown) {
    return (
      <TrackFrame title="لم نجد هذا الطلب">
        <p>تأكد أن الرابط كامل كما وصلك، أو اطلبه من المتجر مرة ثانية.</p>
      </TrackFrame>
    );
  }
  return (
    <TrackFrame title="تعذر فتح الصفحة">
      <p role="alert">{error.message}</p>
      <Button size="main" onClick={onRetry}>
        حاول مرة ثانية
      </Button>
    </TrackFrame>
  );
}
