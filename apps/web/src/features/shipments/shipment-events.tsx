import {
  eventReason,
  type ShipmentEvent,
  shipmentChanges,
  shipmentEventLabel,
} from "@dahab/shared";
import { Dot, Panel, PanelTitle, textLink } from "@/components/ui";
import { formatMoment } from "@/lib/format";
import { mapOf } from "@/lib/map";

/** كل ما حدث للشحنة، الأحدث أولاً */
export function ShipmentEvents({ events }: { events: ShipmentEvent[] }) {
  return (
    <Panel>
      <PanelTitle>ما حدث للشحنة</PanelTitle>
      <ol className="mx-5 divide-y divide-line pb-2">
        {events.toReversed().map((event, index) => (
          <li key={event.id} className="flex items-center gap-3.5 py-3">
            <Dot tone={index === 0 ? "warn" : "brand"} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">
                {shipmentEventLabel(event)}
                {eventReason(event) && `: ${eventReason(event)}`}
              </p>
              <p className="text-xs text-muted">
                {[event.actorName, event.isCover && "يغطي الفرع", event.branchName]
                  .filter(Boolean)
                  .join("، ")}
              </p>
              {event.note && <p className="mt-1 wrap-anywhere">{event.note}</p>}
              {event.place && (
                <a href={mapOf(event.place)} target="_blank" rel="noreferrer" className={textLink}>
                  مكان المندوب
                </a>
              )}
              <Changes details={event.details} />
            </div>
            <time dateTime={event.at} className="shrink-0 font-semibold tabular-nums">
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
