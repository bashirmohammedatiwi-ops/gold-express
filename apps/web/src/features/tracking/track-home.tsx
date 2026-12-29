import { type Tracking, trackDay } from "@dahab/shared";
import { Bike, CalendarClock, Check, Clock, Download, PackageOpen } from "lucide-react";
import { type ReactNode, useState } from "react";
import { StepsLine } from "@/components/steps-line";
import { Button, CopyButton, Notice, Ticket } from "@/components/ui";
import { formatMoment, formatNumber, isoDate } from "@/lib/format";
import { MessageChoice } from "./message-choice";
import { OtherParcels } from "./other-parcels";
import { PhoneLink } from "./phone-link";
import { PlaceButton } from "./place-button";
import { TicketList } from "./ticket-list";
import { TrackFrame } from "./track-frame";
import { type TrackProps, useStep } from "./use-tracking";

/** أين طلبه، ومتى يصل، وكم يجهّز. وما يقدر يفعله الآن فقط */
export function TrackHome({ token, shipment }: TrackProps) {
  const [isFixingPlace, setFixingPlace] = useState(false);
  const { hours, note, deliveredAt, askedDay } = shipment;
  const wasSent = shipment.place === "sent" && !isFixingPlace;
  return (
    <TrackFrame
      shopName={shipment.shopName}
      title={shipment.title}
      below={
        <>
          {hours && (
            <p>
              بين {hourText(hours.from)} و{hourText(hours.to)}
            </p>
          )}
          {deliveredAt && <p>{formatMoment(deliveredAt)}</p>}
          {note && <p>{note}</p>}
        </>
      }
      isFooterPinned
      footer={
        deliveredAt ? (
          <AfterDelivery shipment={shipment} />
        ) : (
          <OnTheWay shipment={shipment}>
            {shipment.place && !wasSent && (
              <PlaceButton token={token} onSent={() => setFixingPlace(false)} />
            )}
          </OnTheWay>
        )
      }
    >
      {shipment.isTest && <Notice tone="warn">شحنة تجربة من مبرمج المتجر. لا تُسلَّم.</Notice>}
      {wasSent && (
        <div className="flex items-center gap-2.5 rounded-control bg-good-wash ps-4 text-good">
          <Check aria-hidden className="size-5.5 shrink-0" />
          <span className="flex-1 py-3">وصل موقعك للمندوب</span>
          <button
            type="button"
            className="min-h-12 px-4 font-semibold"
            onClick={() => setFixingPlace(true)}
          >
            صحّحه
          </button>
        </div>
      )}
      {askedDay && (
        <p className="flex items-center gap-2.5 rounded-control bg-gold-wash px-4 py-3 text-gold-text">
          <Clock aria-hidden className="size-5.5 shrink-0" />
          طلبت {trackDay(askedDay)}. نؤكده لك هنا بعد قليل.
        </p>
      )}
      <Parcel shipment={shipment} />
      <OtherParcels shipment={shipment} />
      <TicketList reports={shipment.reports} />
      <TrackingNumber number={shipment.number} />
      <MessageChoice token={token} shipment={shipment} />
    </TrackFrame>
  );
}

function TrackingNumber({ number }: Pick<Tracking, "number">) {
  return (
    <div className="on-blue flex flex-wrap items-center justify-between gap-2 rounded-control border border-white/15 bg-side/35 px-3.5 py-2">
      <p className="text-sm text-on-brand-muted">
        رقم الشحنة
        <bdi dir="ltr" className="block font-display text-base font-bold text-white select-all">
          {number}
        </bdi>
      </p>
      <CopyButton
        text={String(number)}
        labels={{ idle: "انسخ الرقم", copied: "نُسخ الرقم", failed: "انسخه يدوياً" }}
      />
    </div>
  );
}

/** وصله: أين هو ومن يحمله، وفي الكعب كم يجهّز */
function Parcel({ shipment }: { shipment: Tracking }) {
  const { steps, courier, deliveredAt, place, mayOpen } = shipment;
  // الراجعة والملغاة لا مبلغ فيها يهمه
  const hasAmount = place !== null || deliveredAt !== null;
  if (!steps && !courier && !hasAmount) return null;
  return (
    <Ticket
      isOnBlue
      stub={
        hasAmount && (
          <>
            <Amount amount={shipment.amount} wasDelivered={deliveredAt !== null} />
            {mayOpen !== null && <Opening isAllowed={mayOpen} />}
          </>
        )
      }
    >
      {(steps || courier) && (
        <div className="flex flex-col gap-5">
          {steps && <StepsLine label="أين وصل" steps={steps} isDone={deliveredAt !== null} />}
          {courier && (
            <div className="@container">
              <div className="flex items-center gap-3 @max-[13em]:flex-wrap">
                {/* بخط كبير على هاتف صغير: الاسم وحده، وزر الاتصال سطر تحته */}
                <span className="hidden size-13 shrink-0 @min-[13em]:grid place-items-center rounded-2xl bg-brand-tint text-link">
                  <Bike aria-hidden className="size-7" />
                </span>
                <p className="min-w-0 flex-1 @max-[13em]:basis-full">
                  <b className="block text-lg leading-snug wrap-anywhere">{courier.name}</b>
                  <span className="block text-xs text-muted">مندوبك، ورقمه يظهر اليوم فقط</span>
                </p>
                <PhoneLink phone={courier.phone} isIcon>
                  اتصل بالمندوب
                </PhoneLink>
              </div>
            </div>
          )}
        </div>
      )}
    </Ticket>
  );
}

function Amount({ amount, wasDelivered }: { amount: number; wasDelivered: boolean }) {
  if (amount === 0) {
    return (
      <p className="text-lg font-bold">
        {wasDelivered ? "لم يكن عليك مبلغ" : "مدفوع مسبقاً، لا تدفع شيئاً للمندوب"}
      </p>
    );
  }
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-3">
      <span className="text-muted">{wasDelivered ? "دفعت" : "جهّز نقداً"}</span>
      <b className="figure text-[min(2.75rem,13vw)] leading-tight">{formatNumber(amount)}</b>
    </p>
  );
}

const Opening = ({ isAllowed }: { isAllowed: boolean }) => (
  <p className={`flex items-center gap-2 font-semibold ${isAllowed ? "text-good" : "text-muted"}`}>
    <PackageOpen aria-hidden className="size-6 shrink-0" />
    {isAllowed ? "تقدر تفتح الطرد قبل الدفع" : "الطرد لا يُفتح قبل الدفع"}
  </p>
);

/** زران متجاوران، وبخط كبير واحد تحت الآخر */
const PAIR = "grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2.5";

/** ما ننتظره منه أولاً وبالذهبي: موقعه. وتحته الموعد والمشكلة */
function OnTheWay({ shipment, children }: { shipment: Tracking; children: ReactNode }) {
  const { open } = useStep();
  const mayMove = shipment.days.length > 0;
  const mayReport = shipment.problems.length > 0;
  if (!children && !mayMove && !mayReport) return null;
  // متساويان في الأهمية، فلا يسبق أحدهما الآخر
  const isPair = mayMove && mayReport;
  return (
    <>
      {children}
      <div className={isPair ? PAIR : "flex flex-col gap-2.5"}>
        {mayMove && (
          <Button
            variant={isPair || children ? "secondary" : "gold"}
            size="main"
            onClick={() => open("days")}
          >
            {!isPair && <CalendarClock aria-hidden className="size-5" />}
            {shipment.comesOn === isoDate() ? "اليوم لا يناسبني" : "غيّر الموعد"}
          </Button>
        )}
        {mayReport && (
          <Button variant="secondary" size="main" onClick={() => open("report")}>
            عندي مشكلة
          </Button>
        )}
      </div>
    </>
  );
}

function AfterDelivery({ shipment }: { shipment: Tracking }) {
  const { open } = useStep();
  return (
    <>
      {shipment.hasReceipt && (
        <Button variant="gold" size="main" onClick={() => open("receipt")}>
          <Download aria-hidden className="size-5" />
          نزّل إيصال التسليم
        </Button>
      )}
      {shipment.problems.length > 0 && (
        <div className={PAIR}>
          <Button variant="secondary" size="main" onClick={() => open("report=not_received")}>
            لم أستلمها
          </Button>
          <Button variant="secondary" size="main" onClick={() => open("report")}>
            مشكلة أخرى
          </Button>
        </div>
      )}
    </>
  );
}

const NOON = 12;
function hourText(hour: number): string {
  if (hour === NOON) return "12 ظهراً";
  return `${formatNumber(hour % NOON || NOON)} ${hour % 24 < NOON ? "صباحاً" : "مساءً"}`;
}
