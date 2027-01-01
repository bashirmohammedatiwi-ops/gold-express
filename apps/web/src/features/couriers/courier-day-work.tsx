"use client";

import { type CourierDay, can, counted } from "@dahab/shared";
import { CircleCheck, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { NoteDialog } from "@/components/note-dialog";
import { Button, FormError, Notice, Panel, textLink } from "@/components/ui";
import { useStartScan } from "@/features/scan/use-start-scan";
import { api } from "@/lib/api";
import { formatDay, formatMoment, formatMoney, formatNumber } from "@/lib/format";
import { useMe, useSave } from "@/lib/queries";
import { worksAt } from "@/lib/work";

interface Return {
  /** أين يرجع بعد المسح */
  back: string;
  onClosed?: (() => void) | undefined;
}

/** الخطوة التالية في يومه: موافقة، ثم نتيجة، ثم ما يعود، ثم ما يبقى، ثم التأكيد */
export function CourierDayWork({ day, back, onClosed }: { day: CourierDay } & Return) {
  const me = useMe();
  if (day.state === "closed") return <Closed day={day} mayReopen={can(me, "couriers.supervise")} />;
  if (!worksAt(me, day.branchId, "couriers.witness") || day.courierId === me.id) return null;
  return (
    <>
      {day.offer.fresh + day.offer.kept > 0 && <Offer day={day} />}
      <Closing day={day} back={back} onClosed={onClosed} />
    </>
  );
}

function Closed({ day, mayReopen }: { day: CourierDay; mayReopen: boolean }) {
  const [reopening, setReopening] = useState(false);
  return (
    <Panel className="flex flex-wrap items-center gap-4 p-5">
      <CircleCheck aria-hidden className="size-9 text-good" />
      <p className="flex-1">
        <span className="block text-lg font-bold">
          {day.held.length > 0
            ? `انتهى يومه، وبقي معه ${counted(day.held.length, "shipment")}`
            : "انتهى يومه، ولم يبقَ معه شيء"}
        </span>
        <span className="text-muted">
          شهد {day.witnessName}
          {day.closedAt && `، ${formatMoment(day.closedAt)}`}
        </span>
      </p>
      <Link href="/closing" className={textLink}>
        المندوب التالي
      </Link>
      {mayReopen && (
        <Button variant="quiet" onClick={() => setReopening(true)}>
          افتحه من جديد
        </Button>
      )}
      {reopening && (
        <NoteDialog
          path={`/couriers/${day.courierId}/day/reopen`}
          title={`فتح يوم ${day.courierName} من جديد`}
          label="السبب"
          action="افتح اليوم"
          onClose={() => setReopening(false)}
        />
      )}
    </Panel>
  );
}

/** المندوب يوافق من هاتفه. من لا يستطيع يوافق شفهياً، ويسجلها الموظف باسمه هو */
function Offer({ day: { courierId, offer } }: { day: CourierDay }) {
  const count = offer.fresh + offer.kept;
  const accept = useSave(() =>
    api(`/couriers/${courierId}/day/accept`, {
      method: "POST",
      body: { count, amount: offer.amount },
    }),
  );
  return (
    <Panel waiting className="flex flex-wrap items-center gap-4 p-5">
      <p className="flex-1">
        <span className="block text-lg font-bold">
          تنتظر موافقته: {counted(count, "shipment")}، {formatMoney(offer.amount)}
        </span>
        <span className="text-muted">
          جديدة {formatNumber(offer.fresh)}، وباقية معه حل موعدها {formatNumber(offer.kept)}
        </span>
      </p>
      <Button variant="gold" busy={accept.isPending} onClick={() => accept.mutate(undefined)}>
        وافق أمامي
      </Button>
      <FormError error={accept.error} />
    </Panel>
  );
}

function Closing({ day, back, onClosed }: { day: CourierDay } & Return) {
  const me = useMe();
  const { courierId, branchId, blockers, held } = day;
  const scan = useStartScan(back);
  const [closedDay, setClosedDay] = useState<string>();
  const shown = held.filter(({ isShown, isKept }) => isShown && !isKept).length;
  const kept = held.filter(({ isKept }) => isKept).length + shown;
  const close = useSave(() =>
    api(`/couriers/${courierId}/day/close`, { method: "POST", body: { note: null, kept } }),
  );
  const isReady = Object.values(blockers).every((count) => count === 0);
  // الذهبي للخطوة التالية وحدها، والمسح مسموح قبلها
  const isTurn = day.offer.fresh + day.offer.kept + blockers.result === 0;
  const start = (kind: "back" | "keep") => scan.start({ kind, branchId, courierId });
  // ما بلا نتيجة يُسجل من القائمة أولاً، ثم يُعرف أين يذهب
  const next = blockers.return > 0 ? "back" : blockers.scan > 0 ? "keep" : null;
  return (
    <Panel className="flex flex-col gap-5 p-5">
      {/* من أُقفل يومه السابق بعد منتصف الليل يظهر يومه الجديد مكانه */}
      {closedDay && closedDay !== day.day && (
        <Notice tone="good">انتهى يوم {formatDay(new Date(closedDay))}، وهذا يومه الجديد.</Notice>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Count value={blockers.return} label="تعود إلى المخزن" note="يمسحها المخزن" />
        <Count
          value={kept + blockers.scan}
          label="تبقى معه"
          note={`مُسح منها ${formatNumber(kept)}`}
        />
      </div>
      {blockers.result > 0 && (
        <Notice tone="warn">
          {formatNumber(blockers.result)} بلا نتيجة اليوم. سجّل نتيجة كل واحدة من القائمة.
        </Notice>
      )}
      {blockers.taken > 0 && (
        <Notice tone="warn">
          معه {formatNumber(blockers.taken)} من التجار. يمسحها المخزن قبل أن ينتهي يومه.
        </Notice>
      )}
      {day.withoutPlace > 0 && (
        <Notice tone="warn">
          {formatNumber(day.withoutPlace)} سلّمها بلا موقع. افتح إعدادات هاتفه واسمح للتطبيق بموقعه.
        </Notice>
      )}
      {shown > 0 && (
        <Notice tone="warn">
          مسح المندوب {formatNumber(shown)} بهاتفه. عدّها أمامك قبل أن تؤكد، والتأكيد باسمك.
        </Notice>
      )}
      <div className="flex flex-wrap gap-3">
        {next === "back" && can(me, "shipments.store") && (
          <Button
            size="main"
            variant={isTurn ? "gold" : "secondary"}
            busy={scan.isPending}
            onClick={() => start("back")}
          >
            <ScanBarcode aria-hidden className="size-6" />
            امسح ما يعود: {formatNumber(blockers.return)}
          </Button>
        )}
        {blockers.scan > 0 && (
          <Button
            size="main"
            variant={isTurn && next === "keep" ? "gold" : "secondary"}
            busy={scan.isPending}
            onClick={() => start("keep")}
          >
            <ScanBarcode aria-hidden className="size-6" />
            امسح ما يبقى معه: {formatNumber(blockers.scan)}
          </Button>
        )}
        {isReady && (
          <Button
            size="main"
            variant="gold"
            busy={close.isPending}
            onClick={() =>
              close.mutate(undefined, {
                onSuccess: () => {
                  setClosedDay(day.day);
                  onClosed?.();
                },
              })
            }
            className="grow"
          >
            {kept > 0 ? `أؤكد: ${formatNumber(kept)} أمامي` : "أؤكد: لا يبقى معه شيء"}
          </Button>
        )}
      </div>
      <FormError error={scan.error ?? close.error} />
    </Panel>
  );
}

const Count = ({ value, label, note }: { value: number; label: string; note: string }) => (
  <p className="rounded-control bg-sand px-4 py-3">
    <span className="figure block text-4xl">{formatNumber(value)}</span>
    <span className="block font-semibold">{label}</span>
    <span className="text-xs text-muted">{note}</span>
  </p>
);
