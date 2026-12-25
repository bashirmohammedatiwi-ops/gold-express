import { formatMoment } from "@/lib/format";

interface ShownEvent {
  id: number;
  at: string;
  title: string;
  /** null للنظام نفسه */
  actorName: string | null;
  note: string | null;
}

/** ما حدث في قضية أو تذكرة أو إجراء أو سلفة. الأحدث أولاً */
export const EventList = ({ label, events }: { label: string; events: ShownEvent[] }) => (
  <ol aria-label={label} className="divide-y divide-line">
    {events.toReversed().map(({ id, at, title, actorName, note }) => (
      <li key={id} className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3">
        <div className="min-w-0">
          <p className="font-semibold">{title}</p>
          <p className="text-xs text-muted">{actorName ?? "النظام"}</p>
          {note && <p className="mt-1 wrap-anywhere">{note}</p>}
        </div>
        <time dateTime={at} className="text-xs text-muted">
          {formatMoment(at)}
        </time>
      </li>
    ))}
  </ol>
);
