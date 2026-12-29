import { CARRIED_BY, type Trip } from "@dahab/shared";
import { Badge, OpenLink, Table } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { TripBadge } from "./trip-status";

export function TripTable({ trips }: { trips: Trip[] }) {
  const hasCosts = trips.some(({ cost }) => cost !== null);
  return (
    <Table
      head={[
        "الرحلة",
        "من",
        "إلى",
        "السائق",
        "الحالة",
        "الموعد",
        "حُمّل",
        "وصل",
        ...(hasCosts ? ["الكلفة (د.ع)"] : []),
        "",
      ]}
    >
      {trips.map((trip) => (
        <tr key={trip.id}>
          <td className="font-semibold tabular-nums">{trip.id}</td>
          <td className="whitespace-nowrap">{trip.fromBranchName}</td>
          <td className="whitespace-nowrap">{trip.toBranchName}</td>
          <td>
            {trip.driverName}
            {trip.vehicle && <span className="block text-xs text-muted">{trip.vehicle}</span>}
            {trip.haulerName && (
              <span className="block text-xs text-muted">
                {CARRIED_BY[trip.carriedBy]}: {trip.haulerName}
              </span>
            )}
          </td>
          <td>
            <TripBadge trip={trip} />
          </td>
          <td className="whitespace-nowrap">{formatMoment(trip.arrivedAt ?? trip.expectedAt)}</td>
          <td className="tabular-nums">{formatNumber(trip.loaded)}</td>
          <td className="tabular-nums">
            {formatNumber(trip.arrived)}
            {trip.missing > 0 && (
              <span className="block text-xs text-bad">ناقص {formatNumber(trip.missing)}</span>
            )}
          </td>
          {trip.cost && (
            <td className="tabular-nums">
              <TripCostCell trip={trip} cost={trip.cost} />
            </td>
          )}
          <td className="text-end">
            <OpenLink href={`/trips/${trip.id}`} label={`فتح الرحلة ${trip.id}`} />
          </td>
        </tr>
      ))}
    </Table>
  );
}

function TripCostCell({ trip, cost }: { trip: Trip; cost: NonNullable<Trip["cost"]> }) {
  if (trip.leftAt === null) return <span className="text-muted">عند الانطلاق</span>;
  if (cost.amount === null) return <Badge tone="warn">بلا كلفة</Badge>;
  return (
    <>
      {formatNumber(cost.amount)}
      {cost.note && <span className="block text-xs text-muted">غُيّرت</span>}
    </>
  );
}
