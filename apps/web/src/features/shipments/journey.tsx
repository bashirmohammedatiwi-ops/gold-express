import {
  type Direction,
  type ShipmentEvent,
  type ShipmentSummary,
  STATUS_LABELS,
  type Status,
} from "@dahab/shared";
import clsx from "clsx";
import { Badge, type Tone } from "@/components/ui";
import { formatMoment } from "@/lib/format";

const STEPS = ["الاستلام", "المخزن", "بين الفروع", "التوصيل", "التسليم"] as const;

type Position = Pick<
  ShipmentSummary,
  "status" | "direction" | "originBranchName" | "destinationBranchName" | "currentBranchName"
>;

const STEP_OF: Record<Status, number> = {
  new: 0,
  picked_up: 0,
  at_warehouse: 1,
  in_transit: 2,
  out_for_delivery: 3,
  delivered: 4,
  partially_delivered: 4,
  returned: 0,
  lost: 0,
  cancelled: 0,
};

/** الخطوة الحالية. في مخزن فرع الوجهة تكون قد عبرت مرحلة النقل */
function stepOf(s: Position): number {
  const arrived =
    s.status === "at_warehouse" &&
    s.direction === "forward" &&
    s.currentBranchName === s.destinationBranchName &&
    s.currentBranchName !== s.originBranchName;
  return arrived ? 2 : STEP_OF[s.status];
}

const TONES: Record<Status, Tone> = {
  new: "neutral",
  picked_up: "neutral",
  at_warehouse: "brand",
  in_transit: "brand",
  out_for_delivery: "warn",
  delivered: "good",
  partially_delivered: "good",
  returned: "return",
  lost: "bad",
  cancelled: "neutral",
};

export function StatusBadge({ status, direction }: { status: Status; direction: Direction }) {
  const returning = direction === "return" && status !== "returned" && status !== "lost";
  return (
    <Badge tone={returning ? "return" : TONES[status]}>
      {STATUS_LABELS[status]}
      {returning && "، راجعة"}
    </Badge>
  );
}

/** skipped: مرّت من فوقها بلا أن تحدث، كشحنة لا تغادر فرعها */
type Mark = "skipped" | "done" | "current" | "next" | "delivered" | "returning";

const BETWEEN_BRANCHES = 2;

function marksOf(s: Position, hasMoved = s.originBranchName !== s.destinationBranchName): Mark[] {
  const at = stepOf(s);
  if (s.status === "lost" || s.status === "cancelled") return STEPS.map(() => "next");
  return STEPS.map((_, step) => {
    if (step > at) return "next";
    if (step === BETWEEN_BRANCHES && step < at && !hasMoved) return "skipped";
    if (step < at) return s.direction === "return" ? "returning" : "done";
    if (at === 4) return "delivered";
    return s.direction === "return" ? "returning" : "current";
  });
}

/** معين الخطوة. ألوانه من المتغيرات حتى يعمل على الأبيض وعلى اللازوردي */
function Diamond({ mark, big }: { mark: Mark; big: boolean }) {
  return (
    <span
      className={clsx(
        "block shrink-0 rotate-45",
        big ? "size-3.5" : "size-1.5",
        mark === "done" && "bg-(--journey-done)",
        mark === "current" && [big ? "scale-150" : "scale-[1.7]", "bg-gold"],
        mark === "delivered" && [big ? "scale-150 bg-white" : "scale-[1.7] bg-good"],
        mark === "returning" && [big ? "bg-[#ffb680]" : "bg-return"],
        mark === "skipped" && "border border-(--journey-done) bg-transparent",
        mark === "next" && "border border-(--journey-next) bg-transparent",
      )}
    />
  );
}

function Line({ marks, big }: { marks: Mark[]; big: boolean }) {
  return (
    <>
      {marks.map((mark, step) => (
        <span key={STEPS[step]} className="contents">
          {step > 0 && (
            <span
              className={clsx(
                "flex-1",
                big ? "h-0.5" : "h-px",
                mark === "next" ? "bg-(--journey-next)" : "bg-(--journey-done)",
              )}
            />
          )}
          <Diamond mark={mark} big={big} />
        </span>
      ))}
    </>
  );
}

/** النسخة الصغيرة في صفوف القوائم. الحالة مكتوبة تحتها دائماً */
export function JourneyMini({ shipment }: { shipment: Position }) {
  return (
    <span
      aria-hidden
      className="flex w-26 items-center px-1 [--journey-done:var(--color-link)] [--journey-next:var(--color-step-line)]"
    >
      <Line marks={marksOf(shipment)} big={false} />
    </span>
  );
}

const last = (events: ShipmentEvent[], types: ShipmentEvent["type"][]) =>
  events.findLast((event) => types.includes(event.type));

/** الخط الكامل في رأس صفحة الشحنة، وتحت كل خطوة وقتها ومن نفذها */
export function JourneyFull({ shipment, events }: { shipment: Position; events: ShipmentEvent[] }) {
  const moved = last(events, ["arrive"]) ?? last(events, ["load_transfer"]);
  const marks = marksOf(shipment, moved !== undefined);
  const happened = [
    last(events, ["pick_up"]) ?? events[0],
    events.find((event) => event.type === "warehouse_in"),
    moved,
    last(events, ["go_out", "give_to_carrier"]),
    last(events, ["deliver", "force_deliver"]),
  ];
  return (
    <ol className="grid grid-cols-5 [--journey-done:#fff] [--journey-next:rgb(255_255_255/0.45)]">
      {STEPS.map((label, step) => {
        const mark = marks[step] ?? "next";
        const event = mark === "next" ? undefined : happened[step];
        return (
          <li key={label} aria-current={step === stepOf(shipment) ? "step" : undefined}>
            <div aria-hidden className="mb-4 flex h-6 items-center">
              <Diamond mark={mark} big />
              {step < STEPS.length - 1 && (
                <span
                  className={clsx(
                    "mx-1 h-0.5 flex-1",
                    marks[step + 1] === "next" ? "bg-(--journey-next)" : "bg-(--journey-done)",
                  )}
                />
              )}
            </div>
            <p className="font-semibold">{label}</p>
            {mark === "skipped" && (
              <p className="pe-2 text-xs text-on-brand-muted max-sm:hidden">لم تحتجها</p>
            )}
            {event && (
              <p className="pe-2 text-xs text-on-brand-muted max-sm:hidden">
                {formatMoment(event.at)}
                <span className="block">{event.actorName ?? event.branchName}</span>
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
