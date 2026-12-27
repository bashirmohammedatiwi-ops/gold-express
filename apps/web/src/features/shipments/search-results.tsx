"use client";

import {
  BETWEEN_BRANCHES,
  GOVERNORATES,
  JOURNEY_STEPS,
  type ShipmentSummary,
  STATUS_LABELS,
} from "@dahab/shared";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import { StepsLine } from "@/components/steps-line";
import { Dot, type DotTone, Ticket, textLink } from "@/components/ui";
import { amountText } from "@/lib/format";
import { shipmentsQuery } from "@/lib/queries";
import { marksOf } from "./journey";
import { holderText, turnOf } from "./turn-of";

const SHOWN = 5;
const TONES: Partial<Record<ShipmentSummary["status"], DotTone>> = {
  delivered: "good",
  partially_delivered: "good",
  out_for_delivery: "warn",
  returned: "return",
  lost: "bad",
  cancelled: "none",
};

/** أول ما وُجد تحت خانة البحث وأنت تكتب. الأولى وصل كامل، فأكثر الأسئلة تُجاب بلا فتح شيء */
export function SearchResults({ text }: { text: string }) {
  const { data } = useInfiniteQuery(shipmentsQuery({ q: text }));
  const items = data?.pages[0]?.items;
  const [first, ...others] = items?.slice(0, SHOWN) ?? [];
  return (
    <section
      aria-label="أول النتائج"
      className="absolute inset-x-0 top-full z-20 mt-2 max-h-[70dvh] overflow-y-auto rounded-panel border border-line on-panel p-3.5 shadow-ticket lg:start-auto lg:w-[30rem]"
    >
      <p role="status" className={first ? "sr-only" : "p-3 text-muted"}>
        {!items
          ? "نبحث…"
          : first
            ? `وُجدت ${items.length}`
            : "لا شحنة بهذا. اكتب الرقم أو الهاتف كاملاً"}
      </p>
      {first && <First shipment={first} />}
      {others.length > 0 && (
        <ul className="divide-y divide-line px-2 pt-1.5">
          {others.map((shipment) => (
            <li key={shipment.number}>
              <Link href={`/shipments/${shipment.number}`} className="flex items-center gap-3 py-3">
                <Dot tone={TONES[shipment.status] ?? "brand"} />
                <span className="min-w-0 flex-1">
                  <b className="block font-semibold">{nameOf(shipment)}</b>
                  <span className="block text-xs text-muted">
                    {shipment.storeName ?? shipment.merchantName}، {STATUS_LABELS[shipment.status]}
                  </span>
                </span>
                <b className="tabular-nums">{amountText(shipment.codAmount)}</b>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items && items.length > SHOWN && (
        <Link
          href={`/shipments?q=${encodeURIComponent(text)}`}
          className={`${textLink} flex min-h-11 items-center px-2`}
        >
          كل النتائج
        </Link>
      )}
    </section>
  );
}

const nameOf = ({ recipientName, governorate }: ShipmentSummary) =>
  `${recipientName ?? "بلا اسم"}، ${GOVERNORATES[governorate]}`;

function First({ shipment }: { shipment: ShipmentSummary }) {
  const turn = turnOf(shipment);
  return (
    <Ticket
      stub={
        <p className="flex items-center justify-between gap-3 text-muted">
          <span>
            {shipment.storeName ?? shipment.merchantName}، <bdi dir="ltr">{shipment.number}</bdi>
          </span>
          <Link href={`/shipments/${shipment.number}`} className={textLink}>
            افتحها
          </Link>
        </p>
      }
    >
      <p className="flex items-baseline justify-between gap-3">
        <b className="font-display text-lg">{nameOf(shipment)}</b>
        <b className="figure text-lg">{amountText(shipment.codAmount)}</b>
      </p>
      <p className="mb-3">
        {STATUS_LABELS[shipment.status]}، {holderText(shipment)}.{" "}
        {turn && <b className="font-semibold">الدور على {turn}.</b>}
      </p>
      <StepsLine label="أين وصلت" steps={stepsOf(shipment)} />
    </Ticket>
  );
}

function stepsOf(shipment: ShipmentSummary) {
  return marksOf(shipment)
    .map((mark, step) => ({
      label: JOURNEY_STEPS[step] ?? "",
      mark,
    }))
    .filter(({ mark }, step) => step !== BETWEEN_BRANCHES || mark !== "skipped")
    .map(({ label, mark }) => ({
      label,
      state: mark === "next" ? "next" : mark === "current" ? "now" : "done",
    })) satisfies { label: string; state: "next" | "now" | "done" }[];
}
