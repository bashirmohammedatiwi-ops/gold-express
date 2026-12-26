import { trackDay } from "@dahab/shared";
import { FileText, PackageOpen } from "lucide-react";
import { Button, Notice } from "@/components/ui";
import { formatMoment, formatNumber, isoDate } from "@/lib/format";
import { DayChoice } from "./day-choice";
import { PhoneLink } from "./phone-link";
import { PlaceButton } from "./place-button";
import { TicketList } from "./ticket-list";
import { TrackFrame } from "./track-frame";
import { type TrackProps, useStep } from "./use-tracking";

/** أين طلبه، ومتى يصل، وكم يجهّز. وما يقدر يفعله الآن فقط */
export function TrackHome({ token, shipment }: TrackProps) {
  const { open } = useStep();
  const { shopName, title, hours, note, deliveredAt, courier, askedDay } = shipment;
  const wasDelivered = deliveredAt !== null;
  return (
    <TrackFrame
      eyebrow={`طلبك من ${shopName}`}
      title={title}
      below={
        <>
          {hours && (
            <p className="text-xl font-bold">
              بين {hourText(hours.from)} و{hourText(hours.to)}
            </p>
          )}
          {deliveredAt && <p className="text-xl font-bold">{formatMoment(deliveredAt)}</p>}
          {note && <p className="pt-1">{note}</p>}
        </>
      }
      isFooterPinned
      footer={
        shipment.problems.length > 0 &&
        !wasDelivered && (
          <Button variant="quiet" size="main" className="w-full" onClick={() => open("report")}>
            عندي مشكلة
          </Button>
        )
      }
    >
      {shipment.isTest && <Notice tone="warn">شحنة تجربة من مبرمج المتجر. لا تُسلَّم.</Notice>}
      <Amount
        amount={shipment.amount}
        wasDelivered={wasDelivered}
        isWaiting={shipment.place !== null}
      />
      {shipment.mayOpen !== null && (
        <p className="card flex items-center gap-3 p-4.5 font-bold">
          <PackageOpen aria-hidden className="size-6 shrink-0" />
          {shipment.mayOpen ? "تقدر تفتح الطرد قبل الدفع" : "الطرد لا يُفتح قبل الدفع"}
        </p>
      )}
      {courier && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4.5">
          <p className="flex-1 basis-32">
            <b className="block">{courier.name}، مندوبك</b>
            <span className="text-sm text-muted">رقمه يظهر اليوم فقط</span>
          </p>
          <PhoneLink phone={courier.phone}>اتصل</PhoneLink>
        </div>
      )}
      {shipment.place && <PlaceButton token={token} isSent={shipment.place === "sent"} />}
      {askedDay && <Notice tone="brand">طلبت {trackDay(askedDay)}. نؤكده لك هنا بعد قليل.</Notice>}
      {shipment.days.length > 0 && (
        <DayChoice token={token} days={shipment.days} isToday={shipment.comesOn === isoDate()} />
      )}
      {shipment.hasReceipt && (
        <Button variant="secondary" size="main" onClick={() => open("receipt")}>
          <FileText aria-hidden className="size-5" />
          نزّل إيصال التسليم
        </Button>
      )}
      <TicketList reports={shipment.reports} />
      {wasDelivered && shipment.problems.length > 0 && <AfterDelivery onReport={open} />}
      <p className="pt-2 text-center text-sm text-muted">
        رقم الشحنة <bdi dir="ltr">{shipment.number}</bdi>
      </p>
    </TrackFrame>
  );
}

function Amount({
  amount,
  wasDelivered,
  isWaiting,
}: {
  amount: number;
  wasDelivered: boolean;
  isWaiting: boolean;
}) {
  // الراجعة والملغاة لا مبلغ فيها يهمه
  if (!isWaiting && !wasDelivered) return null;
  if (amount === 0) {
    return (
      <p className="py-1 text-lg font-bold">
        {wasDelivered ? "لم يكن عليك مبلغ" : "مدفوع مسبقاً، لا تدفع شيئاً للمندوب"}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
      <span className="text-lg">{wasDelivered ? "المبلغ الذي دفعته" : "جهّز نقداً"}</span>
      <b className="figure text-[2.125rem] leading-tight">{formatNumber(amount)}</b>
    </p>
  );
}

function AfterDelivery({ onReport }: { onReport: (query: string) => void }) {
  return (
    <section className="card flex flex-col gap-3 p-4.5">
      <div>
        <h2 className="text-lg">لم تصلك، أو فيها مشكلة؟</h2>
        <p className="text-muted">أخبرنا الآن، ونرد عليك هنا.</p>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Button
          variant="secondary"
          size="main"
          className="px-2!"
          onClick={() => onReport("report=not_received")}
        >
          لم أستلمها
        </Button>
        <Button
          variant="secondary"
          size="main"
          className="px-2!"
          onClick={() => onReport("report")}
        >
          مشكلة أخرى
        </Button>
      </div>
    </section>
  );
}

const NOON = 12;
function hourText(hour: number): string {
  if (hour === NOON) return "12 ظهراً";
  return `${formatNumber(hour % NOON || NOON)} ${hour % 24 < NOON ? "صباحاً" : "مساءً"}`;
}
