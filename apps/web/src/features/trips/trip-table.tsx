import type { Trip } from "@dahab/shared";
import { OpenLink, Table } from "@/components/ui";
import { formatMoment, formatNumber } from "@/lib/format";
import { TripBadge } from "./trip-status";

export function TripTable({ trips }: { trips: Trip[] }) {
  return (
    <Table head={["الرحلة", "من", "إلى", "السائق", "الحالة", "الموعد", "حُمّل", "وصل", ""]}>
      {trips.map((trip) => (
        <tr key={trip.id}>
          <td className="font-semibold tabular-nums">{trip.id}</td>
          <td className="whitespace-nowrap">{trip.fromBranchName}</td>
          <td className="whitespace-nowrap">{trip.toBranchName}</td>
          <td>
            {trip.driverName}
            {trip.vehicle && <span className="block text-xs text-muted">{trip.vehicle}</span>}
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
          <td className="text-end">
            <OpenLink href={`/trips/${trip.id}`} label={`فتح الرحلة ${trip.id}`} />
          </td>
        </tr>
      ))}
    </Table>
  );
}
