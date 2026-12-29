"use client";

import {
  CLOSING_NEEDS,
  type CourierDay,
  can,
  type HeldShipmentRow,
  OPERATIONS,
  type Operation,
  RETURN_REASONS,
  reasonShown,
} from "@dahab/shared";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Dot, type DotTone, Panel, PanelTitle, Row, Rows } from "@/components/ui";
import { OperationDialog } from "@/features/shipments/operation-dialog";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { worksAt } from "@/lib/work";

/** نتائج يسجلها الشاهد عن المندوب. التسليم وحده يسجله المندوب بنفسه لأن فيه نقداً */
const RESULTS: readonly Operation[] = ["fail_attempt", "postpone", "not_reached"];

/** ما يستطيع الشاهد فعله على شحنة واحدة أمامه */
function actionsFor(
  { needs, mustReturn, isExtended, isMissing, isKept, isShown, postponeUntil }: HeldShipmentRow,
  maySupervise: boolean,
): Operation[] {
  if (isMissing && !isShown) return [];
  if (needs === "result") {
    return RESULTS.filter((operation) => operation !== "postpone" || postponeUntil !== null);
  }
  if (needs === "return") {
    // المدة وحدها تُمدد. بقية الأسباب تعيد الشحنة مهما كان
    return mustReturn === "time_over" && !isExtended && maySupervise ? ["extend_keep"] : [];
  }
  return needs === "scan" || isKept || isShown ? ["report_missing"] : [];
}

export function HeldPanel({ day }: { day: CourierDay }) {
  const me = useMe();
  const mayWitness =
    day.state !== "closed" &&
    day.courierId !== me.id &&
    worksAt(me, day.branchId, "couriers.witness");
  const [open, setOpen] = useState<{ shipment: HeldShipmentRow; operation: Operation }>();
  const held = day.held.toSorted((a, b) => rank(a) - rank(b));
  return (
    <Panel>
      <PanelTitle>ما معه الآن</PanelTitle>
      {held.length === 0 && <p className="px-5 py-10 text-center text-muted">لا شيء بعهدته.</p>}
      <Rows>
        {held.map((shipment) => (
          <Row
            key={shipment.number}
            mark={<Dot tone={toneOf(shipment)} />}
            asideBelow
            title={
              <Link href={`/shipments/${shipment.number}`} className="hover:text-link">
                {shipment.recipientName ?? "بلا اسم"}{" "}
                <bdi dir="ltr" className="font-normal text-muted tabular-nums">
                  {shipment.number}
                </bdi>
              </Link>
            }
            detail={detailOf(shipment)}
            aside={
              <span className="flex flex-wrap items-center justify-end gap-2">
                {/* أزرار النتائج تقول إنها بلا نتيجة */}
                {!(mayWitness && shipment.needs === "result") && <HeldBadge shipment={shipment} />}
                {mayWitness &&
                  actionsFor(shipment, can(me, "couriers.supervise")).map((operation) => (
                    <Button
                      key={operation}
                      variant={operation === "report_missing" ? "quiet" : "secondary"}
                      onClick={() => setOpen({ shipment, operation })}
                    >
                      {operation === "report_missing" ? "ليست أمامي" : OPERATIONS[operation].label}
                    </Button>
                  ))}
              </span>
            }
          />
        ))}
      </Rows>
      {open && (
        <OperationDialog
          number={open.shipment.number}
          operation={open.operation}
          courierId={RESULTS.includes(open.operation) ? day.courierId : undefined}
          postponeUntil={open.shipment.postponeUntil}
          onClose={() => setOpen(undefined)}
        />
      )}
    </Panel>
  );
}

/** ما ينتظر فعلاً أولاً */
const ORDER = ["result", "return", "scan"];
const rank = ({ needs }: HeldShipmentRow): number =>
  needs === null ? ORDER.length : ORDER.indexOf(needs);

const toneOf = ({ needs, isMissing, isKept, isShown }: HeldShipmentRow): DotTone => {
  if (isShown || isKept) return "good";
  if (isMissing) return "bad";
  if (needs === "return") return "return";
  return needs === null ? "none" : "warn";
};

const detailOf = (s: HeldShipmentRow): string =>
  [
    s.areaName ?? "بلا منطقة",
    formatMoney(s.codAmount),
    `اليوم ${formatNumber(s.dayNumber)} معه`,
    s.isExtended && "مُددت",
    s.postponedTo && `مؤجلة إلى ${formatDate(s.postponedTo)}`,
    reasonShown(s),
    s.mustReturn && RETURN_REASONS[s.mustReturn],
  ]
    .filter(Boolean)
    .join("، ");

function HeldBadge({ shipment }: { shipment: HeldShipmentRow }) {
  const { isMissing, isKept, isShown, needs } = shipment;
  if (isShown && !isKept) return <Badge tone="good">مسحها بهاتفه</Badge>;
  if (isMissing) return <Badge tone="bad">يُبحث عنها</Badge>;
  if (isKept) return <Badge tone="good">مُسحت، تبقى معه</Badge>;
  return (
    needs && <Badge tone={needs === "return" ? "return" : "warn"}>{CLOSING_NEEDS[needs]}</Badge>
  );
}
