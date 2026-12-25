import {
  FAILURE_REASONS,
  type ShipmentEvent,
  shipmentChanges,
  shipmentEventLabel,
} from "@dahab/shared";
import { Panel, PanelTitle } from "@/components/ui";
import { formatMoment } from "@/lib/format";

/** كل ما حدث للشحنة، الأحدث أولاً */
export function ShipmentEvents({ events }: { events: ShipmentEvent[] }) {
  return (
    <Panel>
      <PanelTitle>ما حدث للشحنة</PanelTitle>
      <ol className="divide-y divide-line">
        {events.toReversed().map((event) => (
          <li key={event.id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-5 py-3.5">
            <div className="min-w-0">
              <p className="font-semibold">
                {shipmentEventLabel(event.type)}
                {event.reason && `: ${FAILURE_REASONS[event.reason]}`}
              </p>
              <p className="text-xs text-muted">
                {[event.actorName, event.branchName].filter(Boolean).join("، ")}
              </p>
              {event.note && <p className="mt-1 wrap-anywhere">{event.note}</p>}
              <Changes details={event.details} />
            </div>
            <time dateTime={event.at} className="text-xs text-muted">
              {formatMoment(event.at)}
            </time>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

function Changes({ details }: { details: ShipmentEvent["details"] }) {
  const changes = shipmentChanges(details);
  if (changes.length === 0) return null;
  return (
    <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs">
      {changes.map(({ field, label, before, after }) => (
        <div key={field} className="flex gap-1.5">
          <dt className="text-muted">{label}:</dt>
          <dd>
            <bdi className="text-muted line-through">{before}</bdi> <bdi>{after}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
