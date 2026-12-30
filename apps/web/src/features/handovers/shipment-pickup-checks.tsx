"use client";

import { can, PICKUP_CHECK_ANSWERS, PICKUP_CHECKS, type ShipmentPickupCheck } from "@dahab/shared";
import { useQuery } from "@tanstack/react-query";
import { PhotoStrip } from "@/components/photo-strip";
import { Panel, PanelTitle } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { useTicketScope } from "@/lib/ticket-scope";
import { shipmentPickupChecksQuery } from "@/lib/work-queries";

/** ما وقفت لأجله عند التاجر، ومن أجاب. دليل إذا تلفت بعدها أو نقص منها شيء */
export function ShipmentPickupChecks({ number }: { number: string }) {
  const base = shipmentPickupChecksQuery(number);
  const me = useMe();
  const scope = useTicketScope();
  const enabled = !!scope && can(me, "shipments.read");
  const query = useQuery({ ...base, queryKey: [...base.queryKey, scope], enabled });
  const data = enabled && query.isSuccess ? query.data : [];
  if (data.length === 0) return null;
  return (
    <Panel>
      <PanelTitle>عند استلامها من التاجر</PanelTitle>
      <ul className="divide-y divide-line px-5 pb-2">
        {data.map((check) => (
          <li key={check.id} className="grid gap-3 py-4">
            <p>
              <b className="block">{PICKUP_CHECKS[check.kind]}</b>
              <span className="text-sm text-muted">
                صوّرها {check.askedByName}، {formatMoment(check.askedAt)}
              </span>
            </p>
            {check.value !== null && (
              <p className="tabular-nums">
                قيمتها {formatNumber(check.value)}
                {check.seal && (
                  <>
                    ، والختم <bdi dir="ltr">{check.seal}</bdi>
                  </>
                )}
              </p>
            )}
            {check.photo && <PhotoStrip photos={[check.photo]} />}
            <p>{answerText(check)}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function answerText({ kind, answer, answeredByName, answeredAt, byApp }: ShipmentPickupCheck) {
  if (answer === null) return kind === "packing" ? "ننتظر جواب التاجر" : "ننتظر موافقة المدير";
  const agreedInPerson = kind === "packing" && answer === "agreed" && !byApp;
  return [
    kind === "packing" && answer === "agreed"
      ? "وافق التاجر أن تُرسل بتغليفها"
      : PICKUP_CHECK_ANSWERS[answer],
    answeredByName,
    agreedInPerson && "بلا تطبيق",
    answeredAt && formatMoment(answeredAt),
  ]
    .filter(Boolean)
    .join("، ");
}
