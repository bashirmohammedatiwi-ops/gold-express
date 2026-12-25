import {
  FAILURE_REASONS,
  GOVERNORATES,
  type Governorate,
  OPERATIONS,
  type ShipmentEvent,
} from "@dahab/shared";
import { Panel, PanelTitle } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";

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
                {labelOf(event.type)}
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

const labelOf = (type: ShipmentEvent["type"]) => {
  if (type === "create") return "أُنشئت الشحنة";
  if (type === "edit") return "عُدّلت بياناتها";
  return OPERATIONS[type].label;
};

const FIELDS: Record<string, string> = {
  recipientName: "اسم الزبون",
  recipientPhone: "الهاتف",
  recipientPhone2: "الهاتف الثاني",
  governorate: "المحافظة",
  address: "العنوان",
  codAmount: "المبلغ",
  declaredValue: "قيمة البضاعة",
  pieces: "القطع",
  description: "الوصف",
  notes: "الملاحظة",
  allowOpen: "فتح الطرد",
  fee: "الأجرة",
};
type Values = Record<string, unknown>;

function show(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "فارغ";
  if (value === true) return "يُسمح";
  if (value === false) return "لا يُسمح";
  if (typeof value === "number") return formatNumber(value);
  if (field === "governorate") return GOVERNORATES[value as Governorate] ?? String(value);
  return String(value);
}

function Changes({ details }: { details: ShipmentEvent["details"] }) {
  const before = details?.before as Values | undefined;
  const after = details?.after as Values | undefined;
  if (!before || !after) return null;
  return (
    <dl className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 text-xs">
      {Object.keys(after)
        .filter((field) => field in FIELDS)
        .map((field) => (
          <div key={field} className="flex gap-1.5">
            <dt className="text-muted">{FIELDS[field]}:</dt>
            <dd>
              <bdi className="text-muted line-through">{show(field, before[field])}</bdi>{" "}
              <bdi>{show(field, after[field])}</bdi>
            </dd>
          </div>
        ))}
    </dl>
  );
}
